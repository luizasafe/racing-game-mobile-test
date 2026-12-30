import type * as THREE from 'three';
import type { FriendVehicle } from '../physics/FriendVehicle';
import type { Gt3Id } from '../physics/carSpecs';
import type { VehicleState } from '../physics/VehicleBody';
import { drawOpponent } from '../racing/Rival';
import type { Track } from '../tracks/Track';
import type { Gt3Car } from '../vehicles/Gt3Car';
import { CAR_COLOURS, teamFor, type ColourId } from '../vehicles/carColours';

/** O que cada aparelho conta sobre o próprio carro. */
export interface CarReport {
  /** Lugar na sala; a sala confere que cada um só fala do próprio carro. */
  slot: number;
  /** Qual largada é esta: posições de uma corrida anterior não valem. */
  run: number;
  /** Hora da sala, em ms. */
  time: number;
  state: VehicleState;
  motion: FriendVehicle['motion'];
  braking: boolean;
  /** Metros andados desde a linha de largada. */
  total: number;
  /** Qual dos GT3 ele dirige. */
  model: Gt3Id;
}

const FIELDS = 27;
/** Sem notícia por este tempo, o carro some da pista até ele voltar. */
const HIDE_MS = 1500;
/** Fantasma: some quando está em cima do jogador e aparece aos poucos, em metros. */
const GHOST = { hidden: 2.5, full: 8, opacity: 0.5 };

/** O modelo viaja junto com o freio, para as versões anteriores do jogo continuarem lendo a mensagem. */
const BRAKE_CODE: Record<Gt3Id, [free: number, braking: number]> = { gt3: [0, 1], velkaro: [-1, 2], lacerta: [-2, 3], carmim: [-3, 4], vespera: [-4, 5] };
const modelOf = (braking: number) => (Object.keys(BRAKE_CODE) as Gt3Id[]).find((id) => BRAKE_CODE[id].includes(braking)) ?? 'gt3';

export function pack({ slot, run, time, state, motion, braking, total, model }: CarReport) {
  const { position: p, rotation: q, drivetrain } = state, { velocity: v, spin: w } = motion;
  return Float64Array.of(
    slot, run, time, total, p.x, p.y, p.z, q.x, q.y, q.z, q.w, v.x, v.y, v.z, w.x, w.y, w.z, state.steering ?? 0, BRAKE_CODE[model][Number(braking)],
    drivetrain?.rpm ?? 0, drivetrain?.gear ?? 0, drivetrain?.throttle ?? 0, drivetrain?.tyreSlip ?? 0,
    ...(state.wheelTravel ?? [0, 0, 0, 0]),
  );
}

/** O carro de um amigo na pista deste aparelho. */
export class FriendCar {
  private lastNews = -Infinity;
  private total: number | null = null;
  private ghost = false;
  colour: ColourId = 'laranja';
  /** Número que o amigo escolheu; sem ele, o da cor. */
  number: string | undefined;

  private readonly visuals = new Map<Gt3Id, Gt3Car>();
  private visual: Gt3Car;

  constructor(private readonly vehicle: FriendVehicle, private readonly createVisual: (colour: ColourId, model: Gt3Id) => Gt3Car, colour: ColourId) {
    this.visual = createVisual(colour, 'gt3');
    this.visuals.set('gt3', this.visual);
    this.repaint(colour);
    this.leave();
  }

  /** Como ele aparece nos avisos e no resultado. */
  get name() {
    return `Carro ${CAR_COLOURS[this.colour].label.toLowerCase()}`;
  }

  repaint(colour: ColourId, number?: string) {
    this.colour = colour;
    this.number = number;
    for (const visual of this.visuals.values()) visual.repaint(teamFor(colour, number));
  }

  /** Troca a carroceria quando chega a notícia de que ele dirige outro GT3. */
  private useModel(model: Gt3Id) {
    if (this.visuals.get(model) === this.visual) return;
    const { object } = this.visual;
    this.visual = this.visuals.get(model) ?? this.createVisual(this.colour, model);
    this.visual.repaint(teamFor(this.colour, this.number));
    this.visuals.set(model, this.visual);
    this.visual.object.visible = object.visible;
    this.visual.object.position.copy(object.position);
    this.visual.object.quaternion.copy(object.quaternion);
    object.visible = false;
    if (!this.ghost) this.visual.setOpacity(1);
  }

  /** Metros dele desde a linha; `null` sem notícia. */
  get meters() {
    return this.vehicle.present ? this.total : null;
  }

  /** Espera na vaga dele até chegar a primeira posição. */
  lineUp(spot: Track['spawn']) {
    this.vehicle.placeAt(spot, 0);
    this.vehicle.setPresent(true);
    this.visual.object.visible = true;
    this.lastNews = performance.now();
    this.total = null;
  }

  /** Na tomada de tempo ele é um fantasma: transparente e sem batida. */
  setGhost(ghost: boolean) {
    this.ghost = ghost;
    this.vehicle.setGhost(ghost);
    if (!ghost) this.visual.setOpacity(1);
  }

  leave() {
    this.vehicle.setPresent(false);
    this.visual.object.visible = false;
  }

  receive(data: Float64Array, run: number, toLocal: (time: number) => number) {
    if (data.length !== FIELDS || data[1] !== run || !data.every(Number.isFinite)) return;
    const [, , time, total, px, py, pz, qx, qy, qz, qw, vx, vy, vz, wx, wy, wz, steering, braking, rpm, gear, throttle, tyreSlip, ...wheelTravel] = data;
    this.vehicle.receive({
      time: toLocal(time),
      position: { x: px, y: py, z: pz }, rotation: { x: qx, y: qy, z: qz, w: qw },
      velocity: { x: vx, y: vy, z: vz }, spin: { x: wx, y: wy, z: wz },
      steering, braking: braking > 0, drivetrain: { rpm, gear, throttle, tyreSlip }, wheelTravel,
    });
    this.useModel(modelOf(braking));
    this.total = total;
    this.lastNews = performance.now();
    if (!this.vehicle.present) this.vehicle.setPresent(true);
  }

  /** Chame a cada quadro, antes de a física andar. */
  sync() {
    const now = performance.now();
    this.vehicle.sync(now);
    if (this.vehicle.present && now - this.lastNews > HIDE_MS) this.leave();
  }

  read(): VehicleState | null {
    return this.vehicle.present ? this.vehicle.read() : null;
  }

  render(delta: number, camera: THREE.Camera, player: THREE.Vector3) {
    if (!this.vehicle.present) return;
    drawOpponent(this.visual, this.vehicle.read(), this.vehicle.braking, delta, camera);
    if (!this.ghost) return;
    const { object } = this.visual, shown = (object.position.distanceTo(player) - GHOST.hidden) / (GHOST.full - GHOST.hidden);
    if (shown <= 0) object.visible = false;
    else this.visual.setOpacity(GHOST.opacity * Math.min(1, shown));
  }

  dispose() {
    for (const visual of this.visuals.values()) visual.dispose();
  }
}
