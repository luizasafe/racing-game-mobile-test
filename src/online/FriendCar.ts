import type * as THREE from 'three';
import type { FriendVehicle } from '../physics/FriendVehicle';
import type { VehicleState } from '../physics/VehicleBody';
import { drawOpponent } from '../racing/Rival';
import { describeGap } from '../racing/trackPosition';
import type { Track } from '../tracks/Track';
import type { Gt3Car } from '../vehicles/Gt3Car';
import { CAR_COLOURS, type ColourId } from '../vehicles/carColours';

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
}

const FIELDS = 27;
/** Sem notícia por este tempo, o carro some da pista até ele voltar. */
const HIDE_MS = 1500;
/** Fantasma: some quando está em cima do jogador e aparece aos poucos, em metros. */
const GHOST = { hidden: 2.5, full: 8, opacity: 0.5 };

export function pack({ slot, run, time, state, motion, braking, total }: CarReport) {
  const { position: p, rotation: q, drivetrain } = state, { velocity: v, spin: w } = motion;
  return Float64Array.of(
    slot, run, time, total, p.x, p.y, p.z, q.x, q.y, q.z, q.w, v.x, v.y, v.z, w.x, w.y, w.z, state.steering ?? 0, Number(braking),
    drivetrain?.rpm ?? 0, drivetrain?.gear ?? 0, drivetrain?.throttle ?? 0, drivetrain?.tyreSlip ?? 0,
    ...(state.wheelTravel ?? [0, 0, 0, 0]),
  );
}

/** O carro de um amigo na pista deste aparelho. */
export class FriendCar {
  /** Linha para o painel de tempos. */
  readonly gapRow = document.createElement('div');
  private readonly gapText: HTMLElement;
  private readonly length: number;
  private lastNews = -Infinity;
  private total: number | null = null;
  private ghost = false;
  colour: ColourId = 'laranja';

  constructor(track: Track, private readonly vehicle: FriendVehicle, private readonly visual: Gt3Car, colour: ColourId) {
    this.length = track.nodes.length * track.spacing;
    this.gapRow.className = 'rival-gap';
    this.gapRow.innerHTML = '<span></span><strong>—</strong>';
    this.gapText = this.gapRow.querySelector('strong')!;
    this.repaint(colour);
    this.leave();
  }

  /** Como ele aparece nos avisos e no resultado. */
  get name() {
    return `Carro ${CAR_COLOURS[this.colour].label.toLowerCase()}`;
  }

  repaint(colour: ColourId) {
    this.colour = colour;
    this.visual.repaint(CAR_COLOURS[colour].team);
    const label = this.gapRow.querySelector('span')!;
    label.textContent = CAR_COLOURS[colour].label.toUpperCase();
    this.gapRow.style.setProperty('--car', CAR_COLOURS[colour].team.base);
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
    this.gapRow.hidden = false;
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
    this.gapRow.hidden = true;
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
    this.total = total;
    this.lastNews = performance.now();
    if (!this.vehicle.present) {
      this.vehicle.setPresent(true);
      this.gapRow.hidden = false;
    }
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

  showGap(playerTotal: number, playerKmh: number) {
    if (!this.vehicle.present) return;
    const text = this.total === null ? '—' : describeGap(this.total - playerTotal, this.length, playerKmh, this.vehicle.read().speedKmh);
    if (this.gapText.textContent !== text) this.gapText.textContent = text;
  }

  dispose() {
    this.visual.dispose();
  }
}
