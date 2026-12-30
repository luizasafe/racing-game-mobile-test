import * as THREE from 'three';
import { CARS, isGt3, type CarId, type CarModel, type Gt3Id } from '../physics/carSpecs';
import type { Gt3Vehicle } from '../physics/Gt3Vehicle';
import type { DrivingInput, VehicleState } from '../physics/VehicleBody';
import type { Track } from '../tracks/Track';
import { TRACK } from '../tracks/trackConfigs';
import type { CarVisual } from '../vehicles/CarVisual';
import { Gt3Car } from '../vehicles/Gt3Car';
import type { Team } from '../vehicles/gt3Livery';
import { DifficultyPicker, LEVELS, type Difficulty } from './Difficulty';
import { formatLapTime } from './LapTimer';
import type { RacingLine } from './racingLine';
import { RivalDriver } from './RivalDriver';
import { SectorClock } from './SectorClock';
import { adaptiveSkills, SectorProfile } from './SectorProfile';
import { around } from './trackPosition';

// O adversário na pista: um segundo GT3, com a mesma física, dirigido por um
// piloto no nível escolhido. No adaptativo, ele procura repetir o melhor tempo
// do jogador em cada setor da volta.

/** Larga lado a lado com o jogador, a esta distância da linha. */
const GRID_METERS = -30;
const GRID_SIDE = 3.4;
/** Com pole definida, o segundo larga este tanto atrás. */
const GRID_STAGGER = 8;
/** Entre as duas filas da corrida online: cabe a câmera de quem está na frente. */
const ONLINE_ROW = 10;
/** Ao ser ligado no meio da volta, aparece este tanto à frente. */
const JOIN_AHEAD = 45;
/** Mais longe que isto ele não passa de um ponto na neblina, e não é desenhado. */
const DRAW_DISTANCE = 450;
const NOTICE_SECONDS = 7;
/** Quanto a volta dele demora com cada carro, em relação ao GT3 (voltas simuladas no difícil, no seco). */
const lapFactor = (car: CarId) => (isGt3(car) ? 1 : TRACK.pace.hatches[car]);
const WAITING: DrivingInput = { left: false, right: false, accelerate: false, brake: true, reverse: false };

/** Rodas para fora: o centro do carro passou da borda por mais que isto, em metros. */
const OFF_METERS = 1;
/** Atrapalhado pelo jogador por mais tempo que isto, o setor dele não diz o ritmo, em segundos. */
const HELD_UP_SECONDS = 1;

export class Rival {
  readonly profile = new SectorProfile();
  private readonly difficulty = new DifficultyPicker(() => this.applyProfile());
  /** Seletor de nível para o menu. */
  readonly difficultyControl = this.difficulty.element;
  /** Linhas para o menu: o que ele aprendeu e o ritmo dele. */
  readonly card = document.createElement('p');
  /** Linha para o painel de tempos, com o aviso de que ele melhorou um setor. */
  readonly noticeRow = document.createElement('div');
  private readonly noticeText: HTMLElement;
  private readonly driver: RivalDriver;
  private readonly length: number;
  /** Quem larga na frente; `null` é lado a lado. Vale a partir da próxima ida ao grid. */
  pole: 'player' | 'rival' | null = null;
  /** Largou do grid, então os metros dele valem para a posição na corrida. */
  private fromGrid = false;
  private vehicle: Gt3Vehicle | null = null;
  private visual: CarVisual | null = null;
  /** Um modelo por carro, feito na primeira vez em que ele corre. */
  private readonly visuals = new Map<CarId, CarVisual>();
  /** Nível de uma prova da carreira; `null` vale o que o jogador escolheu. */
  fixedLevel: Difficulty | null = null;
  private enabled = false;
  /** Segundos até ele reagir à largada; nulo depois que saiu. */
  private reaction: number | null = 0;
  /** As luzes já apagaram. */
  private started = false;
  private playerNode = -1;
  private playerMeters: number | null = null;
  private ownMeters = 0;
  /** Metros que cada um andou desde a linha; a diferença é a distância na corrida. */
  private playerTotal = 0;
  private ownTotal = GRID_METERS;
  private readonly playerClock: SectorClock;
  private readonly ownClock: SectorClock;
  private watchedNode = -1;
  private notice = { text: '', seconds: 0 };

  constructor(
    private readonly scene: THREE.Scene,
    private readonly track: Track,
    private readonly line: RacingLine,
    private readonly player: Gt3Vehicle,
    private readonly createVisual: (car: CarId) => CarVisual,
  ) {
    this.length = track.nodes.length * track.spacing;
    this.playerClock = new SectorClock(this.length);
    this.ownClock = new SectorClock(this.length);
    this.driver = new RivalDriver(track, line);
    this.card.className = 'rival-card';
    this.noticeRow.className = 'rival-gap';
    this.noticeRow.innerHTML = '<span>RIVAL</span><strong></strong>';
    this.noticeRow.hidden = true;
    this.noticeText = this.noticeRow.querySelector('strong')!;
    this.applyProfile();
  }

  /** O nível que vale agora. */
  get level() {
    return this.fixedLevel ?? this.difficulty.value;
  }

  private get adaptive() {
    return this.level === 'adaptive';
  }

  /** Nome do nível, para o relatório da volta. */
  get difficultyName() {
    return this.difficulty.name;
  }

  get active() {
    return this.enabled;
  }

  /** Segunda vaga do grid, ao lado da do jogador. */
  get gridSpot(): Track['spawn'] {
    this.driver.reset();
    // Do lado contrário ao traçado: o caminho do jogador até a primeira curva fica livre.
    const side = -Math.sign(this.driver.lineOffsetAt(GRID_METERS + 200)) || 1;
    return this.driver.spotAhead(this.gridMeters, side * GRID_SIDE);
  }

  /** As quatro vagas da corrida online: duas lado a lado e duas atrás delas. */
  get onlineGrid(): Track['spawn'][] {
    this.driver.reset();
    const side = -Math.sign(this.driver.lineOffsetAt(GRID_METERS + 200)) || 1;
    return [0, 1, 2, 3].map((slot) => this.driver.spotAhead(GRID_METERS - (slot > 1 ? ONLINE_ROW : 0), slot % 2 ? side * GRID_SIDE : 0));
  }

  /** Muda a cor do carro dele. */
  repaint(team: Team) {
    for (const visual of this.visuals.values()) visual.repaint(team);
  }

  /** Ele corre sempre com o mesmo carro do jogador. */
  setCar(car: CarModel) {
    if (!this.vehicle || !this.visual) return;
    this.vehicle.setCar(car);
    this.visual.object.visible = false;
    this.visual = this.visualFor(car.spec.id);
    this.visual.object.visible = this.enabled;
  }

  private visualFor(car: CarId) {
    let visual = this.visuals.get(car);
    if (!visual) {
      visual = this.createVisual(car);
      this.visuals.set(car, visual);
      this.scene.add(visual.object);
    }
    return visual;
  }

  private get gridMeters() {
    return GRID_METERS - (this.pole === 'player' ? GRID_STAGGER : 0);
  }

  /** Vaga do jogador quando o adversário é o pole. */
  get secondSpot(): Track['spawn'] {
    this.driver.reset();
    return this.driver.spotAhead(GRID_METERS - GRID_STAGGER, 0);
  }

  /** Volta típica dele, em torno da qual sai o tempo de classificação. */
  get qualifyingLapMs() {
    const { level } = this;
    this.profile.wet = this.line.grip < 1;
    const factor = lapFactor(this.player.car.spec.id);
    if (level === 'adaptive') return this.profile.lapMs * factor;
    // Na chuva a volta fica perto de 20% mais lenta.
    return TRACK.pace.levels[level] * factor * (this.line.grip === 1 ? 1 : 1.2);
  }

  /** Metros desde a linha, para a posição na corrida; `null` se ele não largou junto. */
  get raceMeters() {
    return this.enabled && this.fromGrid ? this.ownTotal : null;
  }

  /** Metros que ele está à frente do jogador. */
  get lead() {
    return this.ownTotal - this.playerTotal;
  }

  /** Estado do carro do adversário, ou `null` quando ele não está na pista. */
  read(): VehicleState | null {
    return this.enabled && this.vehicle ? this.vehicle.read() : null;
  }

  setEnabled(enabled: boolean) {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (!enabled) this.noticeRow.hidden = true;
    if (enabled && !this.vehicle) {
      this.vehicle = this.player.createCompanion(this.track);
      this.visual = this.visualFor(this.player.car.spec.id);
    }
    this.vehicle?.setPresent(enabled);
    if (this.visual) this.visual.object.visible = enabled;
    if (!enabled) return;
    const state = this.player.read();
    const start = this.track.spawn;
    if (Math.hypot(state.position.x - start.x, state.position.z - start.z) < 15 && Math.abs(state.speedKmh) < 5) this.lineUp();
    else this.join(state);
  }

  /** Volta ao grid, junto com o jogador, e espera a largada. */
  restart() {
    this.started = false;
    this.profile.wet = this.line.grip < 1;
    this.playerClock.reset();
    this.watchedNode = -1;
    this.applyProfile();
    this.lineUp();
  }

  /** As luzes apagaram: larga junto com o jogador. */
  go() {
    this.started = true;
  }

  private lineUp() {
    this.driver.reset();
    this.vehicle?.placeAt(this.gridSpot, 0);
    this.reaction = 0.05 + Math.random() * 0.15;
    this.playerNode = -1;
    this.playerMeters = null;
    this.ownMeters = this.length + this.gridMeters;
    this.ownTotal = this.gridMeters;
    this.fromGrid = true;
    this.ownClock.reset();
  }

  /** Entra na pista à frente do jogador, na velocidade dele. */
  private join(state: VehicleState) {
    this.driver.reset();
    const place = this.driver.locate(state.position, -1);
    const spot = this.driver.spotAhead(place.meters + JOIN_AHEAD);
    this.vehicle?.placeAt(spot, Math.max(0, state.speedKmh / 3.6));
    this.reaction = null;
    this.fromGrid = false;
    this.playerNode = place.index;
    this.playerMeters = place.meters;
    this.playerTotal = place.meters;
    this.ownMeters = (place.meters + JOIN_AHEAD) % this.length;
    this.ownTotal = place.meters + JOIN_AHEAD;
    this.ownClock.reset();
  }

  /**
   * Cronometra os setores do jogador, com ou sem adversário na pista: ele aprende
   * só com o melhor de cada um, e já usa o tempo novo na hora.
   */
  watch(delta: number, player: VehicleState) {
    // Os setores guardados são os do GT3; o tempo de outro carro não serve para eles.
    // Nem o tempo ganho com o acerto do carro: os rivais correm sem ele.
    if (!isGt3(this.player.car.spec.id) || this.player.car !== CARS[this.player.car.spec.id]) return;
    const place = this.driver.locate(player.position, this.watchedNode);
    this.watchedNode = place.index;
    const { left, right } = this.track.nodes[place.index];
    const off = place.lateral > left + OFF_METERS || -place.lateral > right + OFF_METERS;
    const done = this.playerClock.update(delta, place.meters, player.speedKmh, off);
    if (!done) return;
    const gained = this.profile.learn(done.sector, done.ms, done.flawedSeconds);
    this.applyProfile();
    if (this.adaptive && gained >= 50) {
      this.notice = { text: `S${done.sector + 1} evoluiu ${(gained / 1000).toFixed(1).replace('.', ',')} s`, seconds: NOTICE_SECONDS };
    }
  }

  private applyProfile() {
    const { level } = this;
    if (level !== 'adaptive') {
      const { skills, pace, expert = false } = LEVELS[level], lapMs = TRACK.pace.levels[level];
      this.driver.skills = skills;
      this.driver.pace = pace;
      this.driver.expertise = expert ? 1 : 0;
      this.driver.racer = expert;
      this.card.textContent = `Faz voltas perto de ${formatLapTime(lapMs * lapFactor(this.player.car.spec.id)).slice(0, -4)} no seco. O carro dele é igual ao seu; muda só o piloto.`;
      return;
    }
    const strength = this.profile.strengthAt(Math.max(0, this.ownClock.current));
    this.driver.skills = adaptiveSkills(strength);
    this.driver.pace = Math.min(1, strength);
    this.driver.expertise = Math.max(0, strength - 1);
    this.driver.racer = true;
    const bests = this.profile.bests.map((ms, i) => `S${i + 1} ${ms === null ? '—' : (ms / 1000).toFixed(1).replace('.', ',')}`).join(' · ');
    this.card.textContent = `Seus melhores setores ${this.profile.wet ? 'na chuva' : 'no seco'}: ${bests}. Ele aprende só com o seu melhor em cada setor e busca a volta de ${formatLapTime(this.profile.lapMs * lapFactor(this.player.car.spec.id)).slice(0, -2)}.`;
  }

  /** O carro dele, enquanto está na pista. */
  get body() {
    return this.enabled ? this.vehicle : null;
  }

  /** Guarda o piloto, os metros e os setores, para o flashback. O carro é guardado à parte. */
  remember(): () => void {
    const { reaction, playerNode, playerMeters, ownMeters, playerTotal, ownTotal, watchedNode } = this;
    const others = [this.driver.remember(), this.playerClock.remember(), this.ownClock.remember()];
    return () => {
      Object.assign(this, { reaction, playerNode, playerMeters, ownMeters, playerTotal, ownTotal, watchedNode });
      for (const restore of others) restore();
    };
  }

  /** Setor rebobinado não ensina nada ao adaptativo. */
  discardSectors() {
    this.playerClock.discard();
    this.ownClock.discard();
  }

  /** Decide os comandos do adversário; chame antes de a física andar. */
  think(delta: number, player: VehicleState) {
    if (!this.enabled || !this.vehicle) return;
    const place = this.driver.locate(player.position, this.playerNode);
    this.playerNode = place.index;
    if (this.playerMeters === null) this.playerTotal = around(place.meters, this.length);
    else this.playerTotal += around(place.meters - this.playerMeters, this.length);
    this.playerMeters = place.meters;

    if (this.reaction !== null) {
      if (this.started) this.reaction -= delta;
      if (this.reaction > 0) { this.vehicle.drive(WAITING); return; }
      this.reaction = null;
    }
    const state = this.vehicle.read();
    this.vehicle.drive(this.driver.update(delta, state, {
      meters: place.meters, lateral: place.lateral, speed: Math.max(0, player.speedKmh / 3.6),
    }));
    const own = this.driver.locate(state.position, this.driver.node);
    this.ownTotal += around(own.meters - this.ownMeters, this.length);
    this.ownMeters = own.meters;
    const sector = this.ownClock.current;
    const done = this.ownClock.update(delta, own.meters, state.speedKmh, this.driver.heldUp);
    if (this.adaptive && done && done.flawedSeconds < HELD_UP_SECONDS) this.profile.correct(done.sector, done.ms);
    if (this.ownClock.current !== sector) this.applyProfile();
    if (this.driver.stuck) this.rescue(player);
  }

  /** Preso em um muro ou atrás do jogador parado: volta para o traçado, sem cair em cima dele. */
  private rescue(player: VehicleState) {
    const spot = this.driver.spotAhead(0);
    const blocked = Math.hypot(player.position.x - spot.x, player.position.z - spot.z) < 14;
    this.vehicle!.placeAt(blocked ? this.driver.spotAhead(30) : spot, 0);
    this.driver.reset();
    this.ownClock.reset();
  }

  /** Desenha o carro onde a física o deixou. */
  render(delta: number, camera: THREE.Camera) {
    if (!this.enabled || !this.vehicle || !this.visual) return;
    drawOpponent(this.visual, this.vehicle.read(), this.vehicle.braking, delta, camera);
    this.notice.seconds -= delta;
  }

  /** Mostra o aviso enquanto ele vale. */
  showNotice() {
    const show = this.enabled && this.notice.seconds > 0;
    this.noticeRow.hidden = !show;
    if (show && this.noticeText.textContent !== this.notice.text) this.noticeText.textContent = this.notice.text;
  }

  dispose() {
    for (const visual of this.visuals.values()) visual.dispose();
  }
}

/** Põe o modelo de outro carro onde a física o deixou. */
export function drawOpponent(visual: CarVisual, state: VehicleState, braking: boolean, delta: number, camera: THREE.Camera) {
  const { object } = visual;
  object.quaternion.set(state.rotation.x, state.rotation.y, state.rotation.z, state.rotation.w);
  object.position.set(0, -0.72, 0).applyQuaternion(object.quaternion).add(state.position as THREE.Vector3);
  object.visible = object.position.distanceTo(camera.position) < DRAW_DISTANCE;
  if (!object.visible) return;
  visual.update(delta, { speedKmh: state.speedKmh, steering: state.steering ?? 0, braking, wheelTravel: state.wheelTravel });
}

export const createRivalCar = (renderer: THREE.WebGLRenderer, reflections: THREE.Texture, team: Team, model: Gt3Id = 'gt3') =>
  new Gt3Car(renderer, reflections, { team, cockpit: false, model });
