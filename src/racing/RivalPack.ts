import * as THREE from 'three';
import type { Gt3Vehicle } from '../physics/Gt3Vehicle';
import type { DrivingInput, VehicleState } from '../physics/VehicleBody';
import type { Track } from '../tracks/Track';
import type { CarVisual } from '../vehicles/CarVisual';
import type { Team } from '../vehicles/gt3Livery';
import { LEVELS } from './Difficulty';
import { laneSpeed } from './laneSpeeds';
import type { RacingLine } from './racingLine';
import type { Racer } from './RaceSession';
import { drawOpponent } from './Rival';
import { RivalDriver, type Opponent, type Skills } from './RivalDriver';
import { sectorAt } from './SectorClock';
import { adaptiveSkills, lapFor, STRENGTH, strengthForLap, type SectorProfile } from './SectorProfile';
import { around, locateOnTrack } from './trackPosition';

// O grid da carreira GT3: nove pilotos no mesmo carro e com a mesma física do
// jogador, cada um com nome, cor, número e ritmo próprios.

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
 * Campeonato: a cada corrida os pilotos tiram parte da diferença, em tempo de volta,
 * para o muito difícil. É a parte que sobra em cada passo; 1 é o ritmo das provas.
 */
const FIELD_STEPS = [1, 0.75, 0.5, 0.3];

/** O mesmo piloto, mais rápido: só a pilotagem melhora, o carro é igual. */
function improved(ability: Ability, step: number, wet: boolean): Ability {
  if (!step) return ability;
  const best = lapFor(wet, STRENGTH.max), now = lapFor(wet, ability.pace + (ability.expertise ?? 0));
  const strength = strengthForLap(wet, best + (now - best) * FIELD_STEPS[step]);
  const skills = strength > 1 ? between(hard.skills, expert.skills, strength - 1)
    : strength > medium.pace ? between(medium.skills, hard.skills, (strength - medium.pace) / (hard.pace - medium.pace))
      : between(easy.skills, medium.skills, Math.max(0, (strength - easy.pace) / (medium.pace - easy.pace)));
  return { skills, pace: Math.min(1, strength), expertise: Math.max(0, strength - 1) };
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
/** Cor de cada piloto, para as listas. */
export const pilotColour = (pilot: string) => PILOTS.find(({ name }) => name === pilot)?.team.base;

/** Número do carro de cada piloto, para as listas. */
export const pilotNumber = (pilot: string) => PILOTS.find(({ name }) => name === pilot)?.team.number;

/** Vagas do grid: a primeira fica a `FIRST` metros da linha; duas faixas, uma vaga a cada `STEP`. */
const FIRST = -14, STEP = 8, LANE = 2.9;
/** No grid os rápidos ficam na frente, com este tanto de sorteio nas vagas. */
const SHUFFLE = 2.5;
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
  /** Segundos até reagir à largada; nulo depois que saiu. */
  reaction: number | null;
  meters: number;
  /** Metros andados desde a linha. */
  total: number;
  /** Quem ele está vigiando: 0 é o jogador. */
  watching: number;
}

/** Onde cada carro está neste quadro. */
interface Spot extends Opponent { id: number }

export class RivalPack {
  private readonly entries: Entry[] = [];
  private enabled = false;
  private started = false;
  private playerNode = -1;
  private playerSlot = PILOTS.length;
  private readonly length: number;
  /** Corrida do campeonato: índice de `FIELD_STEPS`. Vale a partir do próximo `restart`. */
  step = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly track: Track,
    private readonly line: RacingLine,
    private readonly player: Gt3Vehicle,
    /** O que o jogador já mostrou em cada setor, para o piloto adaptativo. */
    private readonly profile: SectorProfile,
    private readonly createVisual: (team: Team) => CarVisual,
  ) {
    this.length = track.nodes.length * track.spacing;
  }

  get active() {
    return this.enabled;
  }

  get size() {
    return PILOTS.length + 1;
  }

  /** Monta mais um carro; chamada aos poucos na tela da carreira, para a largada não engasgar. */
  prepare() {
    const pilot = PILOTS[this.entries.length];
    if (!pilot) return;
    const vehicle = this.player.createCompanion(this.track), visual = this.createVisual(pilot.team);
    const driver = new RivalDriver(this.track, this.line);
    driver.inPack = true;
    vehicle.setPresent(false);
    visual.object.visible = false;
    this.scene.add(visual.object);
    this.entries.push({
      ...pilot, id: this.entries.length + 1, vehicle, visual, driver,
      reaction: null, meters: 0, total: 0, watching: -1,
    });
  }

  setEnabled(enabled: boolean) {
    if (enabled) while (this.entries.length < PILOTS.length) this.prepare();
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    for (const { vehicle, visual } of this.entries) {
      vehicle.setPresent(enabled);
      visual.object.visible = enabled;
    }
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

  /** Todos no grid, esperando a largada. */
  restart() {
    this.started = false;
    this.playerNode = -1;
    if (!this.enabled) return;
    this.profile.wet = this.line.grip < 1;
    // Já deixa calculadas as velocidades das faixas, para a largada não engasgar.
    laneSpeed(this.track, this.line, 0, 0);
    const order = this.entries.map((entry, i) => ({ entry, place: i + Math.random() * SHUFFLE })).sort((a, b) => a.place - b.place);
    order.forEach(({ entry }, slot) => {
      entry.vehicle.setCar(this.player.car);
      entry.vehicle.placeAt(this.slot(slot), 0);
      entry.driver.reset();
      entry.reaction = 0.08 + Math.random() * 0.25;
      entry.total = FIRST - slot * STEP;
      entry.meters = this.length + entry.total;
      entry.watching = -1;
      this.setPace(entry);
    });
  }

  go() {
    this.started = true;
  }

  private setPace({ ability, driver, meters }: Entry) {
    if (ability === 'adaptive') {
      const strength = this.profile.strengthAt(sectorAt(meters % this.length));
      driver.skills = adaptiveSkills(strength);
      driver.pace = Math.min(1, strength);
      driver.expertise = Math.max(0, strength - 1);
    } else {
      const { skills, pace, expertise = 0 } = improved(ability, this.step, this.line.grip < 1);
      Object.assign(driver, { skills, pace, expertise });
    }
    driver.racer = driver.expertise > 0;
  }

  /** Decide os comandos de todos; `playerOut` tira o jogador do caminho deles, depois da chegada. */
  think(delta: number, player: VehicleState, playerOut: boolean) {
    if (!this.enabled) return;
    const spots: Spot[] = [];
    const place = locateOnTrack(this.track, player.position, this.playerNode);
    this.playerNode = place.index;
    if (!playerOut) spots.push({ id: 0, meters: place.meters, lateral: place.lateral, speed: Math.max(0, player.speedKmh / 3.6) });
    const states = this.entries.map((entry) => {
      const state = entry.vehicle.read(), here = entry.driver.locate(state.position, entry.driver.node);
      entry.total += around(here.meters - entry.meters, this.length);
      const sector = sectorAt(entry.meters % this.length);
      entry.meters = here.meters;
      if (entry.ability === 'adaptive' && sectorAt(here.meters) !== sector) this.setPace(entry);
      spots.push({ id: entry.id, meters: here.meters, lateral: here.lateral, speed: Math.max(0, state.speedKmh / 3.6) });
      return state;
    });
    this.entries.forEach((entry, i) => {
      const { driver, vehicle } = entry;
      if (entry.reaction !== null) {
        if (this.started) entry.reaction -= delta;
        if (entry.reaction > 0) { vehicle.drive(WAITING); return; }
        entry.reaction = null;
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
    return this.enabled ? this.entries.map(({ vehicle }) => vehicle) : [];
  }

  /** Guarda os pilotos e os metros de cada um, para o flashback. Os carros são guardados à parte. */
  remember(): () => void {
    if (!this.enabled) return () => {};
    const { playerNode } = this;
    const saved = this.entries.map(({ driver, reaction, meters, total, watching }) => (
      { restoreDriver: driver.remember(), progress: { reaction, meters, total, watching } }));
    return () => {
      this.playerNode = playerNode;
      saved.forEach(({ restoreDriver, progress }, i) => {
        restoreDriver();
        Object.assign(this.entries[i], progress);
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

  /** Para a posição na corrida e o resultado. */
  get racers(): Racer[] {
    return this.entries.map(({ id, name, total }) => ({ id, name, meters: total }));
  }

  /** Para a tabela de tempos. */
  standings() {
    return this.entries.map(({ id, name, total, vehicle, team: { base } }) => (
      { id, name: name.split(' ').pop()!, colour: base, meters: total, speedKmh: vehicle.read().speedKmh }));
  }

  /** Para o mapa, o som e a água da chuva. */
  read() {
    if (!this.enabled) return [];
    return this.entries.map(({ name, vehicle, team: { base } }) => ({ id: name, state: vehicle.read(), colour: base }));
  }

  render(delta: number, camera: THREE.Camera) {
    if (!this.enabled) return;
    for (const { visual, vehicle } of this.entries) drawOpponent(visual, vehicle.read(), vehicle.braking, delta, camera);
  }

  dispose() {
    for (const { visual } of this.entries) visual.dispose();
  }
}
