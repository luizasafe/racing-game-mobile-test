import RAPIER from '@dimforge/rapier3d-compat';
import { DRY, type RoadGrip } from '../racing/roadGrip';
import { WALL_THICKNESS, type Track } from '../tracks/Track';
import { towingAir, type Wake } from './slipstream';

export interface DrivingInput {
  left: boolean;
  right: boolean;
  accelerate: boolean;
  brake: boolean;
  reverse: boolean;
  steering?: number;
  /** Gatilhos analógicos, de 0 a 1; sem eles o pedal vale por inteiro. */
  throttle?: number;
  brakeAmount?: number;
  /** Comandos das ajudas de pilotagem, somados aos do piloto. */
  assist?: AssistCommand;
}

export interface AssistCommand {
  /** Pressão mínima no freio, de 0 a 1. */
  brake?: number;
  /** Máximo de acelerador permitido, de 0 a 1. */
  throttle?: number;
  /** Volante que segue o traçado, de -1 a 1. */
  steering?: number;
}

export interface VehicleState {
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number; w: number };
  speedKmh: number;
  /** Volante de verdade, já com as ajudas: -1 (esquerda) a 1. */
  steering?: number;
  /** Só nos carros com motor simulado. */
  drivetrain?: DrivetrainState;
  /** Quanto cada roda subiu em relação à carroceria, em metros. */
  wheelTravel?: readonly number[];
  /** Contato de cada roda com o chão, na mesma ordem de `wheelTravel`. */
  wheels?: readonly WheelContact[];
}

/** Onde o pneu toca o chão e quanto ele escorrega: base das marcas e da fumaça. */
export interface WheelContact {
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  surface: 'road' | 'kerb' | 'grass';
  /** De 0 (rolando) a 1 (arrastando). */
  slide: number;
}

export interface DrivetrainState {
  rpm: number;
  /** -1 ré, 0 neutro, 1 a 6. */
  gear: number;
  /** De 0 a 1. */
  throttle: number;
  /** Pneu mais exigido, de 0 a 1; 0,5 é o limite de aderência. */
  tyreSlip: number;
}

export function rotateVector(
  q: { x: number; y: number; z: number; w: number },
  v: { x: number; y: number; z: number },
) {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}

/** Rumo, rampa e inclinação lateral do ponto em que o carro é posto. */
function spawnRotation({ yaw, pitch, roll = 0 }: Track['spawn']) {
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2);
  const x = cy * sp, y = sy * cp, z = -sy * sp, w = cy * cp, cr = Math.cos(roll / 2), sr = Math.sin(roll / 2);
  return { x: x * cr + y * sr, y: y * cr - x * sr, z: z * cr + w * sr, w: w * cr - z * sr };
}

/** Tudo o que um carro precisa para continuar de onde estava. */
export interface VehicleMemory {
  position: VehicleState['position'];
  rotation: VehicleState['rotation'];
  /** Recoloca o corpo, com velocidade, giro e o que a física guarda entre passos. */
  restore(): void;
}

/** Projeta uma direção no plano do chão e devolve o vetor unitário. */
export function alongGround(v: { x: number; y: number; z: number }, n: { x: number; y: number; z: number }) {
  const d = v.x * n.x + v.y * n.y + v.z * n.z;
  const x = v.x - n.x * d, y = v.y - n.y * d, z = v.z - n.z * d;
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
}

export interface Surroundings {
  world: RAPIER.World;
  roadColliderHandle: number;
  /** Seco ou molhado: vale para todos os carros deste mundo. */
  grip: RoadGrip;
}

/** Mundo físico da pista: asfalto, laterais e muros. */
export async function createSurroundings(track: Track, timestep: number): Promise<Surroundings> {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = timestep;
  world.numSolverIterations = 8;

  const vergeBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(
    RAPIER.ColliderDesc.trimesh(new Float32Array(track.vergeVertices), new Uint32Array(track.vergeIndices)),
    vergeBody,
  );

  const roadBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const roadCollider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(new Float32Array(track.roadVertices), new Uint32Array(track.roadIndices))
      .setFriction(1.15),
    roadBody,
  );

  // Muros físicos, alinhados aos desenhados e mais altos, como a cerca de um autódromo.
  const barrierBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  for (const wall of track.walls) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(wall.halfLength, 3, WALL_THICKNESS / 2)
        .setTranslation(wall.x, wall.y + 1.8, wall.z)
        .setRotation({ x: 0, y: Math.sin(wall.angleY / 2), z: 0, w: Math.cos(wall.angleY / 2) })
        .setFriction(0.9),
      barrierBody,
    );
  }

  return { world, roadColliderHandle: roadCollider.handle, grip: DRY };
}

/** Grupos de colisão: com tudo, como nasce, ou com nada. */
const EVERYTHING = 0xffffffff, NOTHING = 0;
/** Mudança de velocidade em um passo, em m/s, que só uma batida faz. */
const IMPACT_STEP = 0.35;

/** Partes comuns a qualquer carro: passo fixo, interpolação e reinício. */
export abstract class VehicleBody {
  protected readonly surroundings: Surroundings;
  protected readonly world: RAPIER.World;
  protected readonly roadColliderHandle: number;
  protected readonly chassis: RAPIER.RigidBody;
  protected steering = 0;
  /** Vácuo: velocidade do ar, em m/s, que anda junto com este carro. */
  protected tow = 0;
  private readonly spawn: Track['spawn'];
  private readonly floor: number;
  private accumulator = 0;
  /** Fração do passo já passada no quadro atual. */
  private blend = 0;
  private previousPosition = { x: 0, y: 0, z: 0 };
  private previousRotation = { x: 0, y: 0, z: 0, w: 1 };
  private currentPosition = { ...this.previousPosition };
  private currentRotation = { ...this.previousRotation };
  private speed = 0;
  private ghost = false;
  /** A pancada mais forte desde a última leitura, em m/s. */
  private struck = 0;
  /** De que lado veio: -1 esquerda, 1 direita, 0 de frente ou de trás. */
  private struckSide = 0;
  private before = { x: 0, z: 0 };
  /** Carros que dividem este mundo e avançam junto, no mesmo passo. */
  private readonly companions: VehicleBody[] = [];
  private command: DrivingInput = { left: false, right: false, accelerate: false, brake: false, reverse: false };

  protected constructor(
    surroundings: Surroundings,
    track: Track,
    private readonly timestep: number,
    body: RAPIER.RigidBodyDesc,
    collider: RAPIER.ColliderDesc,
  ) {
    this.surroundings = surroundings;
    this.world = surroundings.world;
    this.roadColliderHandle = surroundings.roadColliderHandle;
    this.spawn = track.spawn;
    this.floor = track.floor;
    this.chassis = this.world.createRigidBody(
      body.setTranslation(track.spawn.x, track.spawn.y + 0.78, track.spawn.z).setRotation(spawnRotation(track.spawn)),
    );
    this.world.createCollider(collider, this.chassis);
    this.captureCurrent();
    this.previousPosition = { ...this.currentPosition };
    this.previousRotation = { ...this.currentRotation };
  }

  /** A pancada desde a última chamada (`force` em m/s, 0 sem batida) e o lado dela. */
  takeImpact() {
    const hit = { force: this.struck, side: this.struckSide };
    this.struck = 0;
    return hit;
  }

  /** Aplica as forças de um passo; o mundo avança em seguida. */
  protected abstract applyForces(input: DrivingInput): void;

  private captureCurrent() {
    const p = this.chassis.translation();
    const q = this.chassis.rotation();
    this.currentPosition = { x: p.x, y: p.y, z: p.z };
    this.currentRotation = { x: q.x, y: q.y, z: q.z, w: q.w };
    const v = this.chassis.linvel();
    const forward = rotateVector(q, { x: 0, y: 0, z: -1 });
    this.speed = (v.x * forward.x + v.y * forward.y + v.z * forward.z) * 3.6;
  }

  private beginStep() {
    this.previousPosition = { ...this.currentPosition };
    this.previousRotation = { ...this.currentRotation };
    this.applyForces(this.command);
    const { x, z } = this.chassis.linvel();
    this.before = { x, z };
  }

  private endStep() {
    // Pneu nenhum muda a velocidade tão de repente em um passo só: foi muro ou outro carro.
    const { x, z } = this.chassis.linvel();
    const jolt = Math.hypot(x - this.before.x, z - this.before.z);
    if (jolt > IMPACT_STEP && jolt > this.struck) {
      this.struck = jolt;
      // Empurrado para a esquerda: a pancada veio da direita.
      const right = rotateVector(this.chassis.rotation(), { x: 1, y: 0, z: 0 });
      const across = ((x - this.before.x) * right.x + (z - this.before.z) * right.z) / jolt;
      this.struckSide = Math.abs(across) > 0.5 ? -Math.sign(across) : 0;
    }
    if (this.chassis.translation().y < this.floor) this.reset();
    this.captureCurrent();
  }

  /** Põe outro carro neste mundo; ele anda dentro do `update` deste. */
  protected addCompanion(other: VehicleBody) {
    this.companions.push(other);
  }

  /** O vácuo de cada carro neste passo; fantasma não dá nem pega. */
  private static shareAir(cars: VehicleBody[]) {
    const wakes = new Map<VehicleBody, Wake>();
    if (cars.length > 1) {
      for (const car of cars) {
        if (car.ghost) continue;
        const forward = rotateVector(car.currentRotation, { x: 0, y: 0, z: -1 });
        wakes.set(car, { position: car.currentPosition, forward, velocity: car.chassis.linvel() });
      }
    }
    for (const car of cars) {
      const own = wakes.get(car);
      car.tow = own ? towingAir(own.position, own.forward, wakes, car) : 0;
    }
  }

  /** Comandos que valem a partir do próximo passo. */
  drive(input: DrivingInput) {
    this.command = input;
  }

  /** Tira o carro da pista (sem colisão nem movimento) ou o devolve a ela. */
  setPresent(present: boolean) {
    // Desligar o corpo não basta: no Rapier 0.19 o colisor dele ainda pode barrar
    // outro carro que chegue ao mesmo lugar. Sem grupos, ele não toca em nada.
    this.chassis.setEnabled(present);
    this.refreshCollisions();
  }

  /** Fantasma: está na pista, mas ninguém encosta nele. */
  setGhost(ghost: boolean) {
    this.ghost = ghost;
    this.refreshCollisions();
  }

  /** Em quem este carro bate. */
  protected get touches() {
    return EVERYTHING;
  }

  private refreshCollisions() {
    this.chassis.collider(0).setCollisionGroups(this.present && !this.ghost ? this.touches : NOTHING);
  }

  get present() {
    return this.chassis.isEnabled();
  }

  /** Velocidade (m/s) e giro (rad/s) nos eixos do mundo. */
  get motion() {
    return { velocity: this.chassis.linvel(), spin: this.chassis.angvel() };
  }

  update(frameDelta: number, input: DrivingInput): VehicleState {
    this.drive(input);
    const cars = [this, ...this.companions.filter((car) => car.present)];
    this.accumulator += Math.min(frameDelta, 0.1);
    const maxSteps = Math.round(0.1 / this.timestep);
    let steps = 0;
    while (this.accumulator >= this.timestep && steps < maxSteps) {
      VehicleBody.shareAir(cars);
      for (const car of cars) car.beginStep();
      this.world.step();
      for (const car of cars) car.endStep();
      this.accumulator -= this.timestep;
      steps++;
    }
    if (steps === maxSteps && this.accumulator >= this.timestep) this.accumulator = 0;

    const alpha = this.accumulator / this.timestep;
    for (const car of this.companions) car.blend = alpha;
    this.blend = alpha;
    return this.read();
  }

  /** Posição entre os dois últimos passos, para o desenho ficar suave. */
  protected read(): VehicleState {
    const alpha = this.blend;
    const position = {
      x: this.previousPosition.x + (this.currentPosition.x - this.previousPosition.x) * alpha,
      y: this.previousPosition.y + (this.currentPosition.y - this.previousPosition.y) * alpha,
      z: this.previousPosition.z + (this.currentPosition.z - this.previousPosition.z) * alpha,
    };
    const rotation = {
      x: this.previousRotation.x + (this.currentRotation.x - this.previousRotation.x) * alpha,
      y: this.previousRotation.y + (this.currentRotation.y - this.previousRotation.y) * alpha,
      z: this.previousRotation.z + (this.currentRotation.z - this.previousRotation.z) * alpha,
      w: this.previousRotation.w + (this.currentRotation.w - this.previousRotation.w) * alpha,
    };
    const length = Math.hypot(rotation.x, rotation.y, rotation.z, rotation.w) || 1;
    rotation.x /= length; rotation.y /= length; rotation.z /= length; rotation.w /= length;
    return { position, rotation, speedKmh: this.speed };
  }

  reset() {
    this.placeAt(this.spawn, 0);
  }

  /** Coloca o carro em um ponto da pista, já andando a `speed` m/s. */
  placeAt(place: Track['spawn'], speed: number) {
    const { x, y, z } = place, rotation = spawnRotation(place);
    const forward = rotateVector(rotation, { x: 0, y: 0, z: -1 });
    this.chassis.setTranslation({ x, y: y + 0.78, z }, true);
    this.chassis.setRotation(rotation, true);
    this.chassis.setLinvel({ x: forward.x * speed, y: forward.y * speed, z: forward.z * speed }, true);
    this.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steering = 0;
    this.accumulator = 0;
    this.captureCurrent();
    this.previousPosition = { ...this.currentPosition };
    this.previousRotation = { ...this.currentRotation };
  }

  /** Guarda o carro como está agora, para o flashback. */
  remember(): VehicleMemory {
    const { chassis } = this, { position, rotation } = this.read();
    const place = chassis.translation(), facing = chassis.rotation(), velocity = chassis.linvel(), spin = chassis.angvel();
    const own = {
      steering: this.steering, tow: this.tow, accumulator: this.accumulator, blend: this.blend, speed: this.speed,
      previousPosition: this.previousPosition, previousRotation: this.previousRotation,
      currentPosition: this.currentPosition, currentRotation: this.currentRotation,
    };
    return {
      position, rotation,
      restore: () => {
        chassis.setTranslation(place, true);
        chassis.setRotation(facing, true);
        chassis.setLinvel(velocity, true);
        chassis.setAngvel(spin, true);
        Object.assign(this, own);
      },
    };
  }

  /** Só para o desenho: mostra o carro entre dois instantes guardados. */
  drawBetween(from: VehicleMemory, to: VehicleMemory, share: number) {
    this.previousPosition = from.position;
    this.previousRotation = from.rotation;
    this.currentPosition = to.position;
    this.currentRotation = to.rotation;
    this.blend = share;
  }

  dispose() {
    this.world.free();
  }
}
