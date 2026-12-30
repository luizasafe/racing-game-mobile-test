import * as THREE from 'three';
import type { Gt3Vehicle } from '../physics/Gt3Vehicle';
import type { DrivingInput, VehicleState } from '../physics/VehicleBody';
import type { Track } from '../tracks/Track';
import type { CarVisual } from '../vehicles/CarVisual';
import type { Team } from '../vehicles/gt3Livery';
import { LEVELS, type Difficulty } from './Difficulty';
import { laneSpeed } from './laneSpeeds';
import type { RacingLine } from './racingLine';
import type { Racer } from './RaceSession';
import { drawOpponent } from './Rival';
import { RivalDriver, type Opponent, type Skills } from './RivalDriver';
import { sectorAt } from './SectorClock';
import { adaptiveSkills, lapFor, STRENGTH, strengthForLap, type SectorProfile } from './SectorProfile';
import { CARS, isGt3, type CarId } from '../physics/carSpecs';
import { around, locateOnTrack } from './trackPosition';
import { TyreSystem } from './TyreSystem';
import { PACE_EDGE, teamCar } from './teams';
import { TRACK } from '../tracks/trackConfigs';

// O grid de vários carros: até nove pilotos com a mesma física do
// jogador, cada um com nome, cor, número e ritmo próprios. Na carreira GT3 cada um
// tem o seu nível; na corrida rápida todos andam perto da dificuldade escolhida.

interface Ability { skills: Skills; pace: number; expertise?: number }

const between = (a: Skills, b: Skills, share: number): Skills => ({
  steering: a.steering + (b.steering - a.steering) * share,
  braking: a.braking + (b.braking - a.braking) * share,
  aggression: a.aggression + (b.aggression - a.aggression) * share,
});
const { easy, medium, hard, expert } = LEVELS;
/** Entre o médio e o difícil; `share` 0 é o médio. */
const upperMedium = (share: number): Ability => ({ skills: between(medium.skills, hard.skills, share), pace: medium.pace + (hard.pace - medium.pace) * share });
/** Entre o difícil e o muito difícil. */
const upperHard = (share: number): Ability => ({ skills: between(hard.skills, expert.skills, share), pace: 1, expertise: share });

/**
 * O grid evolui a cada prova de GT3, da primeira até a Decisão do campeonato. `gap` é a parte
 * que sobra da diferença, em tempo de volta, para o muito difícil; `craft`, de 0 a 1, é o quanto
 * eles sabem de ultrapassar, defender e aguentar pressão. O carro não melhora.
 */
const FIELD_STEPS = [
  { gap: 1, craft: 0.2 }, { gap: 0.88, craft: 0.35 }, { gap: 0.78, craft: 0.45 },
  { gap: 0.7, craft: 0.55 }, { gap: 0.5, craft: 0.7 }, { gap: 0.3, craft: 0.85 }, { gap: 0.1, craft: 1 },
];

/** Os níveis, de força (ritmo + perícia) para as falhas do piloto. */
function skillsFor(strength: number): Skills {
  return strength > 1 ? between(hard.skills, expert.skills, strength - 1)
    : strength > medium.pace ? between(medium.skills, hard.skills, (strength - medium.pace) / (hard.pace - medium.pace))
      : between(easy.skills, medium.skills, Math.max(0, (strength - easy.pace) / (medium.pace - easy.pace)));
}

/** Na corrida rápida: o quanto cada nível sabe disputar posição. */
const LEVEL_CRAFT: Record<Difficulty, number> = { easy: 0.25, medium: 0.5, hard: 0.7, expert: 1, adaptive: 0.65 };
/** E o quanto os pilotos se espalham em volta dele, em força: do mais rápido ao mais lento. */
const SPREAD = [0.02, -0.05];

/** O mesmo piloto, mais rápido: só a pilotagem melhora, o carro é igual. */
function improved(ability: Ability, step: number, wet: boolean): Ability {
  if (!step) return ability;
  const best = lapFor(wet, STRENGTH.max), now = lapFor(wet, ability.pace + (ability.expertise ?? 0));
  const strength = strengthForLap(wet, best + (now - best) * FIELD_STEPS[step].gap);
  return { skills: skillsFor(strength), pace: Math.min(1, strength), expertise: Math.max(0, strength - 1) };
}

interface Pilot { name: string; team: Team; ability: Ability | 'adaptive' }

const team = (base: string, accent: string, number: string, dark = '#14171c', light = '#f3f1ea'): Team => ({ base, dark, light, accent, number });

/** As cores ficam longe das seis que o jogador pode escolher. */
const PILOTS: Pilot[] = [
  { name: 'Otto Belmar', team: team('#17191e', '#e4bd70', '91', '#050608'), ability: upperHard(0.6) },
  { name: 'Lia Quadros', team: team('#e9ecef', '#d0202c', '11', '#1a1d23', '#ffffff'), ability: upperHard(0.4) },
  { name: 'Téo Marins', team: team('#12a3a3', '#f2f4f5', '41'), ability: 'adaptive' },
  { name: 'Ruy Calvet', team: team('#6d1428', '#e9c46a', '64'), ability: upperMedium(0.65) },
  { name: 'Bia Toral', team: team('#e85aa0', '#23262d', '18'), ability: upperMedium(0.5) },
  { name: 'Ivo Sartori', team: team('#8d949c', '#ff6a1a', '50'), ability: upperMedium(0.35) },
  { name: 'Cora Vidal', team: team('#6bb7ee', '#12295c', '07'), ability: { ...medium, pace: medium.pace + 0.01 } },
  { name: 'Nando Frey', team: team('#1b2a5c', '#7fd3ff', '77'), ability: { ...medium, pace: medium.pace - 0.01 } },
  { name: 'Davi Rangel', team: team('#a5d82a', '#1d3a12', '23'), ability: easy },
];

export const PILOT_NAMES = PILOTS.map(({ name }) => name);
/** Cores e número do carro de cada piloto, para a classificação. */
export const pilotTeam = (pilot: string) => PILOTS.find(({ name }) => name === pilot)?.team;

/** Vagas do grid: a primeira fica a `FIRST` metros da linha; duas faixas, uma vaga a cada `STEP`. */
const FIRST = -14, STEP = 8, LANE = 2.9;
/** No grid os rápidos tendem a ficar na frente; o sorteio nas vagas põe alguns deles atrás, tendo de passar: mais no fim do campeonato. */
const SHUFFLE = [4, 9];
/** Com o pneu quente demais, o piloto alivia até este tanto da aderência para ele não acabar antes da prova. */
const TYRE_CARE = 0.12;
const WAITING: DrivingInput = { left: false, right: false, accelerate: false, brake: true, reverse: false };
/** Só carros a menos que isto contam como tráfego, em metros. */
const NEARBY = 90;
/** Troca de carro a vigiar só quando outro está este tanto mais perto. */
const SWITCH = 4;

interface Entry extends Pilot {
  id: number;
  driver: RivalDriver;
  vehicle: Gt3Vehicle;
  visual: CarVisual;
  /** Um modelo por carro, feito na primeira vez em que ele corre. */
  visuals: Map<CarId, CarVisual>;
  /** Diferença de força dele em relação ao nível escolhido, na corrida rápida. */
  offset: number;
  /** Força da equipe no campeonato; 0 fora dele. */
  power: number;
  /** Segundos até reagir à largada; nulo depois que saiu. */
  reaction: number | null;
  meters: number;
  /** Metros andados desde a linha. */
  total: number;
  /** Pneus e freios dele, com as mesmas regras do jogador. */
  tyres: TyreSystem;
  /** Quem ele está vigiando: 0 é o jogador. */
  watching: number;
}

/** Onde cada carro está neste quadro. */
interface Spot extends Opponent { id: number }
/** Tempo da média da freada de cada carro, em segundos. */
const SLOWING_SECONDS = 0.08;

export class RivalPack {
  private readonly entries: Entry[] = [];
  private enabled = false;
  private started = false;
  private playerNode = -1;
  /** Velocidade e freada de cada carro no quadro anterior, pelo id. */
  private readonly pedals = new Map<number, { speed: number; slowing: number }>();
  private readonly length: number;
  /** Etapa da carreira: índice de `FIELD_STEPS`. Vale a partir do próximo `restart`. */
  step = 0;
  /** Pneus e freios esquentam e gastam, como no campeonato. Vale a partir do próximo `restart`. */
  wear = false;
  /** Vida dos pneus já usados de cada piloto; `null` são novos. Vale a partir do próximo `restart`. */
  usedTyres: Record<string, number[]> | null = null;
  /** Quantos adversários correm (1 a 9). Vale a partir do próximo `setEnabled`. */
  count = PILOTS.length;
  /** Dificuldade da corrida rápida; `null` é a carreira, com o nível de cada piloto. */
  level: Difficulty | null = null;
  /** Vaga do jogador, de 0 (pole) a `count` (último). Vale a partir do próximo `restart`. */
  playerSlot = PILOTS.length;
  /** Ordem dos outros no grid, pelos nomes (da classificação); `null` sorteia. */
  order: string[] | null = null;
  private shown = 0;
  private readonly lines = new Map<CarId, RacingLine>();
  /** Quem está no box, na classificação: não corre nem aparece. */
  private readonly boxed = new Set<number>();
  /** No campeonato, o carro e a pintura de cada piloto; `null` usa os de sempre. Vale a partir do próximo `restart`. */
  lineup: ((pilot: string) => { team: Team; car: CarId; power: number }) | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly track: Track,
    private readonly line: RacingLine,
    private readonly player: Gt3Vehicle,
    /** O que o jogador já mostrou em cada setor, para o piloto adaptativo. */
    private readonly profile: SectorProfile,
    private readonly createVisual: (team: Team, car: CarId) => CarVisual,
  ) {
    this.length = track.nodes.length * track.spacing;
  }

  get active() {
    return this.enabled;
  }

  get size() {
    return this.count + 1;
  }

  /** Os pilotos que estão nesta corrida. */
  private get field() {
    const field = this.entries.slice(0, this.shown);
    return this.boxed.size ? field.filter(({ id }) => !this.boxed.has(id)) : field;
  }

  /** Na carreira os GT3 do grid são todos o primeiro GT3; na corrida rápida, o carro do jogador. */
  private get model(): CarId {
    const car = this.player.car.spec.id;
    return !this.level && isGt3(car) ? 'gt3' : car;
  }

  /** Monta mais um carro; chamada aos poucos na tela da carreira, para a largada não engasgar. */
  prepare() {
    const pilot = PILOTS[this.entries.length];
    if (!pilot) return;
    const car = this.model;
    const vehicle = this.player.createCompanion(this.track), visual = this.createVisual(pilot.team, car);
    const driver = new RivalDriver(this.track, this.line);
    driver.inPack = true;
    vehicle.setPresent(false);
    visual.object.visible = false;
    this.scene.add(visual.object);
    this.entries.push({
      ...pilot, id: this.entries.length + 1, vehicle, visual, visuals: new Map([[car, visual]]), offset: 0, power: 0,
      driver, tyres: new TyreSystem(this.line.points),
      reaction: null, meters: 0, total: 0, watching: -1,
    });
  }

  setEnabled(enabled: boolean) {
    const shown = enabled ? this.count : 0;
    if (enabled) while (this.entries.length < shown) this.prepare();
    this.enabled = enabled;
    if (shown === this.shown && !this.boxed.size) return;
    this.shown = shown;
    this.boxed.clear();
    this.entries.forEach(({ vehicle, visual }, i) => {
      vehicle.setPresent(i < shown);
      visual.object.visible = i < shown;
    });
  }

  /** O traçado com as velocidades de um carro: no campeonato, cada equipe tem o seu. */
  private lineFor(car: CarId) {
    if (this.line.car === CARS[car]) return this.line;
    let line = this.lines.get(car);
    if (!line) {
      line = this.line.twin();
      line.setCar(CARS[car]);
      this.lines.set(car, line);
    }
    if (line.grip !== this.line.grip) line.setGrip(this.line.grip);
    return line;
  }

  /** Põe o piloto no carro dele: o da equipe, no campeonato, ou o do jogador. */
  private useCar(entry: Entry) {
    const own = this.lineup?.(entry.name), car = own?.car ?? this.model;
    entry.team = own?.team ?? PILOTS[entry.id - 1].team;
    // O acerto é só do jogador: eles correm com o carro padrão, preparado pela equipe no campeonato.
    entry.power = own?.power ?? 0;
    entry.vehicle.setCar(own ? teamCar(CARS[own.car], own.power) : CARS[car]);
    // A linha é a do modelo; a força da equipe entra no ritmo (`PACE_EDGE`).
    entry.driver.useLine(this.lineFor(car));
    let visual = entry.visuals.get(car);
    if (!visual) {
      visual = this.createVisual(entry.team, car);
      entry.visuals.set(car, visual);
      this.scene.add(visual.object);
    }
    visual.repaint(entry.team);
    if (visual === entry.visual) return;
    entry.visual.object.visible = false;
    visual.object.visible = true;
    entry.visual = visual;
  }

  private slot(index: number): Track['spawn'] {
    const meters = FIRST - index * STEP, count = this.track.nodes.length;
    const node = this.track.nodes[(Math.round(meters / this.track.spacing) + count) % count];
    const side = Math.max(1.3 - node.right, Math.min(node.left - 1.3, index % 2 ? -LANE : LANE));
    return {
      x: node.x + node.tz * side, y: node.y, z: node.z - node.tx * side,
      yaw: Math.atan2(-node.tx, -node.tz), pitch: Math.atan(node.grade),
    };
  }

  /** O jogador larga em último. */
  get playerSpot() {
    return this.slot(this.playerSlot);
  }

  /** Velocidades das faixas de cada carro que vai correr. */
  private warmLanes() {
    for (const car of new Set(this.field.map(({ name }) => this.lineup?.(name).car ?? this.model))) laneSpeed(this.track, this.lineFor(car), 0, 0);
  }

  /** Todos no grid, esperando a largada. */
  restart() {
    this.started = false;
    this.playerNode = -1;
    this.pedals.clear();
    if (!this.enabled) return;
    this.profile.wet = this.line.grip < 1;
    // Já deixa calculadas as velocidades das faixas, para a largada não engasgar.
    this.warmLanes();
    const craft = this.craft, shuffle = SHUFFLE[0] + (SHUFFLE[1] - SHUFFLE[0]) * craft;
    const field = this.field;
    // Na corrida rápida os ritmos são sorteados entre os pilotos; o grid segue o ritmo, com o mesmo sorteio nas vagas.
    if (this.level && !this.order) this.drawPace();
    const rank = this.level ? [...field].sort((a, b) => b.offset - a.offset) : field;
    const order = this.order
      ? [...field].sort((a, b) => this.order!.indexOf(a.name) - this.order!.indexOf(b.name))
      : rank.map((entry, i) => ({ entry, place: i + Math.random() * shuffle })).sort((a, b) => a.place - b.place).map(({ entry }) => entry);
    const mine = Math.max(0, Math.min(this.playerSlot, order.length));
    order.forEach((entry, i) => {
      const slot = i < mine ? i : i + 1;
      this.useCar(entry);
      entry.vehicle.placeAt(this.slot(slot), 0);
      entry.driver.reset();
      entry.vehicle.renewTyres();
      entry.tyres.reset(this.line.grip < 1, this.usedTyres?.[entry.name]);
      entry.driver.tyreGrip = 1;
      entry.reaction = 0.08 + Math.random() * (0.4 - 0.25 * craft);
      entry.total = FIRST - slot * STEP;
      entry.meters = this.length + entry.total;
      entry.watching = -1;
      this.setPace(entry);
    });
  }

  go() {
    this.started = true;
  }

  /** Classificação do campeonato: todos no box; cada um entra na pista com `send`. */
  openSession() {
    this.setEnabled(true);
    this.pedals.clear();
    this.playerNode = -1;
    this.profile.wet = this.line.grip < 1;
    this.warmLanes();
    for (const entry of this.field) {
      this.useCar(entry);
      this.box(entry, true);
    }
  }

  private box(entry: Entry, boxed: boolean) {
    if (boxed) this.boxed.add(entry.id); else this.boxed.delete(entry.id);
    entry.vehicle.setPresent(!boxed);
    entry.visual.object.visible = !boxed;
  }

  private entryOf(name: string) {
    return this.entries.find((entry) => entry.name === name)!;
  }

  /** Põe um piloto na pista já andando, a `meters` da linha (negativo antes dela), de pneus novos. Sem velocidade, vale a da volta lançada. */
  send(name: string, meters: number, speed: number | null) {
    const entry = this.entryOf(name), { driver, vehicle } = entry, { points } = this.line, count = points.length;
    this.box(entry, false);
    driver.reset();
    const index = ((Math.round(meters / this.track.spacing) % count) + count) % count, from = points[index], to = points[(index + 2) % count];
    vehicle.placeAt({ ...driver.spotAhead(index * this.track.spacing), yaw: Math.atan2(from.x - to.x, from.z - to.z) }, speed ?? (TRACK.runUpSpeed ?? 170) / 3.6);
    vehicle.renewTyres();
    entry.tyres.reset(this.line.grip < 1);
    driver.tyreGrip = 1;
    entry.reaction = null;
    entry.total = meters;
    entry.meters = index * this.track.spacing;
    entry.watching = -1;
    this.pedals.delete(entry.id);
    this.setPace(entry);
  }

  /** Tira um piloto da pista. */
  recall(name: string) {
    this.box(this.entryOf(name), true);
  }

  /** Metros andados por ele desde a linha. */
  metersOf(name: string) {
    return this.entryOf(name).total;
  }

  private get craft() {
    return this.level ? LEVEL_CRAFT[this.level] : FIELD_STEPS[this.step].craft;
  }

  /** Espalha os ritmos entre os pilotos da corrida rápida. */
  private drawPace(field = this.field) {
    const steps = field.map((_, i) => SPREAD[0] + (SPREAD[1] - SPREAD[0]) * i / Math.max(1, field.length - 1));
    for (const entry of field) entry.offset = steps.splice(Math.floor(Math.random() * steps.length), 1)[0];
  }

  /** Volta de classificação de cada um, em torno da volta típica do nível (`lapMs`). */
  qualifying(lapMs: number, random = Math.random) {
    while (this.entries.length < this.count) this.prepare();
    const wet = this.line.grip < 1;
    // Na carreira cada piloto tem o nível dele, o mesmo com que vai correr.
    if (!this.level) return this.entries.slice(0, this.count).map(({ name, ability }) => {
      const edge = 1 - PACE_EDGE * (this.lineup?.(name).power ?? 0);
      let strength: number;
      if (ability === 'adaptive') strength = strengthForLap(wet, this.profile.lapMs);
      else {
        const { pace, expertise = 0 } = improved(ability, this.step, wet);
        strength = pace + expertise;
      }
      return { name, ms: Math.round(lapFor(wet, strength) * edge * (1 + (random() * 2 - 1) * 0.006)) };
    });
    const level = this.level ?? 'adaptive';
    const base = level === 'adaptive' ? strengthForLap(wet, this.profile.lapMs) : LEVELS[level].pace + (LEVELS[level].expert ? 1 : 0);
    const field = this.entries.slice(0, this.count);
    this.drawPace(field);
    return field.map(({ name, offset }) => {
      const strength = Math.max(STRENGTH.min, Math.min(STRENGTH.max, base + offset));
      return { name, ms: Math.round(lapMs * lapFor(wet, strength) / lapFor(wet, base) * (1 + (random() * 2 - 1) * 0.006)) };
    });
  }

  private setPace({ ability, driver, meters, offset, power }: Entry) {
    if (this.level) {
      const sector = sectorAt(meters % this.length);
      const chosen = this.level === 'adaptive' ? null : LEVELS[this.level];
      const base = chosen ? chosen.pace + (chosen.expert ? 1 : 0) : this.profile.strengthAt(sector);
      const strength = Math.max(STRENGTH.min, Math.min(STRENGTH.max, base + offset));
      driver.skills = chosen ? skillsFor(strength) : adaptiveSkills(strength);
      driver.pace = Math.min(1, strength);
      driver.expertise = Math.max(0, strength - 1);
    } else if (ability === 'adaptive') {
      const strength = this.profile.strengthAt(sectorAt(meters % this.length));
      driver.skills = adaptiveSkills(strength);
      driver.pace = Math.min(1, strength);
      driver.expertise = Math.max(0, strength - 1);
    } else {
      const { skills, pace, expertise = 0 } = improved(ability, this.step, this.line.grip < 1);
      Object.assign(driver, { skills, pace, expertise });
    }
    driver.pace *= 1 + PACE_EDGE * power;
    driver.racer = driver.expertise > 0;
    driver.craft = this.craft;
  }

  /** Decide os comandos de todos; `playerOut` tira o jogador do caminho deles, depois da chegada. */
  think(delta: number, player: VehicleState, playerOut: boolean) {
    if (!this.enabled) return;
    const spots: Spot[] = [];
    const place = locateOnTrack(this.track, player.position, this.playerNode);
    this.playerNode = place.index;
    if (!playerOut) spots.push({ id: 0, meters: place.meters, lateral: place.lateral, speed: Math.max(0, player.speedKmh / 3.6) });
    const field = this.field;
    const states = field.map((entry) => {
      const state = entry.vehicle.read(), here = entry.driver.locate(state.position, entry.driver.node);
      entry.total += around(here.meters - entry.meters, this.length);
      const sector = sectorAt(entry.meters % this.length);
      entry.meters = here.meters;
      const learns = this.level ? this.level === 'adaptive' : entry.ability === 'adaptive';
      if (learns && sectorAt(here.meters) !== sector) this.setPace(entry);
      spots.push({ id: entry.id, meters: here.meters, lateral: here.lateral, speed: Math.max(0, state.speedKmh / 3.6) });
      return state;
    });
    if (delta > 0) for (const spot of spots) {
      const before = this.pedals.get(spot.id) ?? { speed: spot.speed, slowing: 0 };
      const slowing = before.slowing + (Math.max(-20, Math.min(20, (before.speed - spot.speed) / delta)) - before.slowing) * Math.min(1, delta / SLOWING_SECONDS);
      this.pedals.set(spot.id, { speed: spot.speed, slowing });
      spot.slowing = Math.max(0, slowing);
    }
    field.forEach((entry, i) => {
      const { driver, vehicle } = entry;
      if (entry.reaction !== null) {
        if (this.started) entry.reaction -= delta;
        if (entry.reaction > 0) { vehicle.drive(WAITING); return; }
        entry.reaction = null;
      }
      if (this.wear) {
        entry.tyres.update(delta, vehicle, states[i]);
        // Vale o eixo que segura menos: é ele que escapa primeiro.
        const { grip } = vehicle.condition;
        driver.tyreGrip = Math.min(grip[0] + grip[1], grip[2] + grip[3]) / 2 * (1 - TYRE_CARE * entry.tyres.overheat);
      }
      const near = spots.filter(({ id, meters }) => id !== entry.id && Math.abs(around(meters - entry.meters, this.length)) < NEARBY);
      const main = this.choose(entry, near);
      if ((main?.id ?? -1) !== entry.watching) {
        entry.watching = main?.id ?? -1;
        driver.meet();
      }
      vehicle.drive(driver.update(delta, states[i], main, near.filter((spot) => spot !== main)));
      if (driver.stuck) this.rescue(entry, spots);
    });
  }

  /** Os carros que estão na pista. */
  get bodies() {
    return this.field.map(({ vehicle }) => vehicle);
  }

  /** Guarda os pilotos e os metros de cada um, para o flashback. Os carros são guardados à parte. */
  remember(): () => void {
    if (!this.enabled) return () => {};
    const { playerNode } = this;
    const saved = this.field.map((entry) => ({ entry, ...entry })).map(({ entry, driver, tyres, reaction, meters, total, watching }) => (
      { entry, restoreDriver: driver.remember(), restoreTyres: tyres.remember(), progress: { reaction, meters, total, watching } }));
    return () => {
      this.playerNode = playerNode;
      this.pedals.clear();
      saved.forEach(({ entry, restoreDriver, restoreTyres, progress }) => {
        restoreDriver();
        restoreTyres();
        Object.assign(entry, progress);
      });
    };
  }

  /** Quem ele vigia de perto: o mais próximo, com preferência para quem está à frente. */
  private choose(entry: Entry, near: Spot[]) {
    const distance = ({ meters }: Spot) => {
      const gap = around(meters - entry.meters, this.length);
      return gap < 0 ? -gap * 2 : gap;
    };
    let best: Spot | null = null;
    for (const spot of near) if (!best || distance(spot) < distance(best)) best = spot;
    const current = near.find(({ id }) => id === entry.watching);
    return best && current && distance(current) < distance(best) + SWITCH ? current : best;
  }

  /** Preso: volta ao traçado no primeiro lugar livre atrás de onde parou. */
  private rescue(entry: Entry, spots: Spot[]) {
    const free = [0, -14, -28, -42, -56].find((offset) => spots.every(({ id, meters }) =>
      id === entry.id || Math.abs(around(meters - entry.meters - offset, this.length)) > 12));
    if (free === undefined) return;
    entry.vehicle.placeAt(entry.driver.spotAhead(free), 0);
    entry.driver.reset();
  }

  /** Vida dos pneus de cada piloto. */
  get tyreLives(): Record<string, number[]> {
    return Object.fromEntries(this.field.map(({ name, tyres }) => [name, tyres.lives]));
  }

  /** Para a posição na corrida e o resultado. */
  get racers(): Racer[] {
    return this.field.map(({ id, name, total }) => ({ id, name, meters: total }));
  }

  /** Para a tabela de tempos. */
  standings() {
    return this.field.map(({ id, name, total, vehicle, team: { base } }) => (
      { id, name: name.split(' ').pop()!, colour: base, meters: total, speedKmh: vehicle.read().speedKmh }));
  }

  /** Para o mapa, o som e a água da chuva. */
  read() {
    return this.field.map(({ name, vehicle, team: { base } }) => ({ id: name, state: vehicle.read(), colour: base }));
  }

  render(delta: number, camera: THREE.Camera) {
    for (const { visual, vehicle } of this.field) drawOpponent(visual, vehicle.read(), vehicle.braking, delta, camera);
  }

  dispose() {
    for (const { visuals } of this.entries) for (const visual of visuals.values()) visual.dispose();
  }
}
