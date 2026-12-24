import RAPIER from '@dimforge/rapier3d-compat';
import type { Track } from '../tracks/Track';
import { VehicleBody, type DrivetrainState, type Surroundings, type VehicleState } from './VehicleBody';

// O carro de quem está do outro lado da internet. A pilotagem acontece no
// aparelho dele; aqui o carro persegue as posições recebidas, adivinhando onde
// ele está agora. A força é limitada, então um toque entre os carros empurra
// os dois em vez de parecer uma batida em um muro.

type Vector = { x: number; y: number; z: number };

export interface FriendState {
  /** Hora em que ele estava ali, no relógio deste aparelho, em ms. */
  time: number;
  position: Vector;
  rotation: Vector & { w: number };
  velocity: Vector;
  spin: Vector;
  steering: number;
  braking: boolean;
  drivetrain: DrivetrainState;
  wheelTravel: readonly number[];
}

/** Sem notícia por mais que isto, em segundos, ele para de ser adivinhado. */
const MAX_GUESS = 0.4;
/** Mais longe que isto do lugar certo, em metros, pula direto para lá. */
const SNAP_DISTANCE = 5;
const SNAP_ANGLE = 1;
const PULL = { position: 8, rotation: 10 };
const LIMIT = { acceleration: 50, spin: 60 };

const plus = (a: Vector, b: Vector, k = 1): Vector => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const size = (v: Vector) => Math.hypot(v.x, v.y, v.z);
const STILL: Vector = { x: 0, y: 0, z: 0 };

type Quaternion = Vector & { w: number };
const multiply = (a: Quaternion, b: Quaternion): Quaternion => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

/** Giro de `spin` rad/s durante `seconds`. */
function turnOf(spin: Vector, seconds: number): Quaternion {
  const rate = size(spin), half = (rate * seconds) / 2;
  const k = rate > 1e-6 ? Math.sin(half) / rate : 0;
  return { x: spin.x * k, y: spin.y * k, z: spin.z * k, w: Math.cos(half) };
}

/** Curva o vetor no plano da pista. */
function yawed(v: Vector, angle: number): Vector {
  const c = Math.cos(angle), s = Math.sin(angle);
  return { x: v.x * c + v.z * s, y: v.y, z: v.z * c - v.x * s };
}

/** Vai de `from` a `to` andando no máximo `step`. */
function towards(from: Vector, to: Vector, step: number): Vector {
  const change = plus(to, from, -1), length = size(change);
  return length <= step ? to : plus(from, change, step / length);
}

/** Grupo 2, que bate em todos menos no próprio grupo: 16 bits do grupo e 16 do filtro. */
const FRIENDS = 0x0002fffd;

export class FriendVehicle extends VehicleBody {
  private latest: FriendState | null = null;
  /** Hora da simulação: anda a passos fixos e segue o relógio de verdade de perto. */
  private clock = 0;

  constructor(surroundings: Surroundings, track: Track, private readonly step: number, collider: RAPIER.ColliderDesc) {
    super(surroundings, track, step, RAPIER.RigidBodyDesc.dynamic().setGravityScale(0).setCanSleep(false), collider);
  }

  /** Um amigo não bate em outro aqui: essa batida acontece nos aparelhos deles. */
  protected override get touches() {
    return FRIENDS;
  }

  get braking() {
    return this.latest?.braking ?? true;
  }

  /** Posição nova dele; as que chegam fora de ordem são ignoradas. */
  receive(state: FriendState) {
    if (!this.latest || state.time > this.latest.time) this.latest = state;
  }

  /** Acerta a hora da simulação; chame a cada quadro, antes de a física andar. */
  sync(now: number) {
    const drift = now - this.clock;
    this.clock += Math.abs(drift) > 100 ? drift : drift * 0.05;
  }

  override placeAt(place: Track['spawn'], speed: number) {
    super.placeAt(place, speed);
    this.latest = null;
  }

  override read(): VehicleState {
    const { latest } = this;
    return { ...super.read(), steering: latest?.steering, drivetrain: latest?.drivetrain, wheelTravel: latest?.wheelTravel };
  }

  protected applyForces() {
    const { chassis, latest } = this;
    this.clock += this.step * 1000;
    if (!latest) {
      chassis.setLinvel(STILL, true);
      chassis.setAngvel(STILL, true);
      return;
    }
    const silence = (this.clock - latest.time) / 1000, lost = silence > MAX_GUESS;
    const age = Math.max(-MAX_GUESS, Math.min(MAX_GUESS, silence));
    const position = plus(latest.position, yawed(latest.velocity, (latest.spin.y * age) / 2), age);
    const rotation = multiply(turnOf(latest.spin, age), latest.rotation);
    const velocity = lost ? STILL : yawed(latest.velocity, latest.spin.y * age);
    const spin = lost ? STILL : latest.spin;

    const here = chassis.translation(), facing = chassis.rotation();
    const error = multiply(rotation, { x: -facing.x, y: -facing.y, z: -facing.z, w: facing.w });
    const sign = error.w < 0 ? -2 : 2;
    const twist = { x: error.x * sign, y: error.y * sign, z: error.z * sign };
    const offset = plus(position, here, -1);
    if (size(offset) > SNAP_DISTANCE || size(twist) > SNAP_ANGLE) {
      chassis.setTranslation(position, true);
      chassis.setRotation(rotation, true);
      chassis.setLinvel(velocity, true);
      chassis.setAngvel(spin, true);
      return;
    }
    chassis.setLinvel(towards(chassis.linvel(), plus(velocity, offset, PULL.position), LIMIT.acceleration * this.step), true);
    chassis.setAngvel(towards(chassis.angvel(), plus(spin, twist, PULL.rotation), LIMIT.spin * this.step), true);
  }
}
