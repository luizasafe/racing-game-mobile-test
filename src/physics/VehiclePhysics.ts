import RAPIER from '@dimforge/rapier3d-compat';
import { WALL_THICKNESS, type Track } from '../tracks/Track';

export interface DrivingInput {
  left: boolean;
  right: boolean;
  accelerate: boolean;
  brake: boolean;
  reverse: boolean;
  steering?: number;
}

export interface VehicleState {
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number; w: number };
  speedKmh: number;
}

const FIXED_DT = 1 / 60;
const WHEEL_RADIUS = 0.36;
const SUSPENSION_REST = 0.16;
const SUSPENSION_TRAVEL = 0.3;
const WHEEL_ANCHORS = [
  { x: -0.82, y: -0.25, z: -1.35, front: true },
  { x: 0.82, y: -0.25, z: -1.35, front: true },
  { x: -0.82, y: -0.25, z: 1.35, front: false },
  { x: 0.82, y: -0.25, z: 1.35, front: false },
];

function rotateVector(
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

/** Rumo e inclinação da rampa no ponto de largada. */
function spawnRotation({ yaw, pitch }: Track['spawn']) {
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2);
  return { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp };
}

/** Projeta uma direção no plano do chão e devolve o vetor unitário. */
function alongGround(v: { x: number; y: number; z: number }, n: { x: number; y: number; z: number }) {
  const d = v.x * n.x + v.y * n.y + v.z * n.z;
  const x = v.x - n.x * d, y = v.y - n.y * d, z = v.z - n.z * d;
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
}

export class VehiclePhysics {
  private readonly world: RAPIER.World;
  private readonly chassis: RAPIER.RigidBody;
  private readonly roadColliderHandle: number;
  private readonly spawn: Track['spawn'];
  private readonly floor: number;
  private accumulator = 0;
  private previousPosition = { x: 0, y: 0.72, z: 0 };
  private previousRotation = { x: 0, y: 0, z: 0, w: 1 };
  private currentPosition = { ...this.previousPosition };
  private currentRotation = { ...this.previousRotation };
  private speed = 0;
  private steering = 0;

  private constructor(
    world: RAPIER.World,
    chassis: RAPIER.RigidBody,
    roadColliderHandle: number,
    spawn: Track['spawn'],
    floor: number,
  ) {
    this.world = world;
    this.chassis = chassis;
    this.roadColliderHandle = roadColliderHandle;
    this.spawn = spawn;
    this.floor = floor;
    this.captureCurrent();
    this.previousPosition = { ...this.currentPosition };
    this.previousRotation = { ...this.currentRotation };
  }

  static async create(track: Track): Promise<VehiclePhysics> {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = FIXED_DT;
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

    // Muros físicos, alinhados aos desenhados.
    const barrierBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    for (const wall of track.walls) {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(wall.halfLength, 1.3, WALL_THICKNESS / 2)
          .setTranslation(wall.x, wall.y + 0.1, wall.z)
          .setRotation({ x: 0, y: Math.sin(wall.angleY / 2), z: 0, w: Math.cos(wall.angleY / 2) })
          .setFriction(0.9),
        barrierBody,
      );
    }

    const chassis = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(track.spawn.x, track.spawn.y + 0.78, track.spawn.z)
        .setRotation(spawnRotation(track.spawn))
        .setLinearDamping(0.08)
        .setAngularDamping(1.4)
        .setCanSleep(false),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.98, 0.43, 2.02)
        .setMass(850)
        .setFriction(0.8)
        .setRestitution(0.02),
      chassis,
    );

    return new VehiclePhysics(world, chassis, roadCollider.handle, track.spawn, track.floor);
  }

  private captureCurrent() {
    const p = this.chassis.translation();
    const q = this.chassis.rotation();
    this.currentPosition = { x: p.x, y: p.y, z: p.z };
    this.currentRotation = { x: q.x, y: q.y, z: q.z, w: q.w };
    const v = this.chassis.linvel();
    const forward = rotateVector(q, { x: 0, y: 0, z: -1 });
    this.speed = (v.x * forward.x + v.y * forward.y + v.z * forward.z) * 3.6;
  }

  private simulateStep(input: DrivingInput) {
    // As forças aplicadas nos pontos das rodas persistem entre os passos do Rapier.
    // Zerar os acumuladores evita que a suspensão e a tração se somem indefinidamente.
    this.chassis.resetForces(true);
    this.chassis.resetTorques(true);

    const bodyPosition = this.chassis.translation();
    const bodyRotation = this.chassis.rotation();
    const linearVelocity = this.chassis.linvel();
    const angularVelocity = this.chassis.angvel();
    const forward = rotateVector(bodyRotation, { x: 0, y: 0, z: -1 });
    const right = rotateVector(bodyRotation, { x: 1, y: 0, z: 0 });

    const steerTarget = (input.steering ?? (Number(input.right) - Number(input.left))) * 0.48;
    this.steering += (steerTarget - this.steering) * Math.min(1, FIXED_DT * 5.5);
    const speedMs = Math.hypot(linearVelocity.x, linearVelocity.y, linearVelocity.z);
    const forwardSpeed = linearVelocity.x * forward.x + linearVelocity.y * forward.y + linearVelocity.z * forward.z;
    const steerAngle = this.steering * Math.max(0.28, 1 - speedMs / 48);

    let groundedWheels = 0;
    for (const wheel of WHEEL_ANCHORS) {
      const anchor = rotateVector(bodyRotation, wheel);
      const origin = {
        x: bodyPosition.x + anchor.x,
        y: bodyPosition.y + anchor.y,
        z: bodyPosition.z + anchor.z,
      };
      const ray = new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 });
      const hit = this.world.castRayAndGetNormal(
        ray,
        SUSPENSION_REST + SUSPENSION_TRAVEL + WHEEL_RADIUS,
        true,
        undefined,
        undefined,
        undefined,
        this.chassis,
      );
      if (!hit) continue;
      groundedWheels++;

      const distance = hit.timeOfImpact;
      const suspensionLength = distance - WHEEL_RADIUS;
      const compression = Math.max(0, Math.min(SUSPENSION_TRAVEL, SUSPENSION_REST - suspensionLength));
      const contact = ray.pointAt(distance);
      const rx = contact.x - bodyPosition.x;
      const ry = contact.y - bodyPosition.y;
      const rz = contact.z - bodyPosition.z;
      const pointVelocity = {
        x: linearVelocity.x + angularVelocity.y * rz - angularVelocity.z * ry,
        y: linearVelocity.y + angularVelocity.z * rx - angularVelocity.x * rz,
        z: linearVelocity.z + angularVelocity.x * ry - angularVelocity.y * rx,
      };
      // O apoio age na perpendicular do chão: em rampa, a gravidade puxa o carro morro abaixo.
      const normal = hit.normal.y < 0
        ? { x: -hit.normal.x, y: -hit.normal.y, z: -hit.normal.z }
        : hit.normal;
      const closingSpeed = pointVelocity.x * normal.x + pointVelocity.y * normal.y + pointVelocity.z * normal.z;
      const springForce = Math.max(0, compression * 24000 - closingSpeed * 3000);
      this.chassis.addForceAtPoint(
        { x: normal.x * springForce, y: normal.y * springForce, z: normal.z * springForce }, contact, true,
      );

      let wheelForward = forward;
      let wheelRight = right;
      if (wheel.front) {
        const c = Math.cos(steerAngle), s = Math.sin(steerAngle);
        wheelForward = {
          x: forward.x * c + right.x * s,
          y: forward.y * c + right.y * s,
          z: forward.z * c + right.z * s,
        };
        wheelRight = {
          x: right.x * c - forward.x * s,
          y: right.y * c - forward.y * s,
          z: right.z * c - forward.z * s,
        };
      }
      wheelForward = alongGround(wheelForward, normal);
      wheelRight = alongGround(wheelRight, normal);

      const longitudinalSpeed =
        pointVelocity.x * wheelForward.x + pointVelocity.y * wheelForward.y + pointVelocity.z * wheelForward.z;
      const lateralSpeed = pointVelocity.x * wheelRight.x + pointVelocity.y * wheelRight.y + pointVelocity.z * wheelRight.z;
      const normalLoad = springForce;
      const onRoad = hit.collider.handle === this.roadColliderHandle;
      const surfaceGrip = onRoad ? 1 : 0.38;
      const frictionLimit = normalLoad * 1.05 * surfaceGrip;
      const lateralForce = Math.max(-frictionLimit, Math.min(frictionLimit, -lateralSpeed * 5200 * surfaceGrip));
      const MAX_SPEED_MS = 160 / 3.6;
      const wantsReverse = input.reverse;
      const canDriveForward = forwardSpeed < MAX_SPEED_MS;
      const canDriveReverse = forwardSpeed > -7.5;
      const driveForce = input.brake ? 0 : wantsReverse
        ? (canDriveReverse && forwardSpeed <= 1.2 ? -1250 : 0)
        : (input.accelerate && canDriveForward ? 2100 : 0);
      // Parado e sem pedal, o freio segura o carro na rampa.
      const holding = !input.accelerate && !input.reverse && Math.abs(forwardSpeed) < 0.6;
      const brakeForce = holding || input.brake || (wantsReverse && forwardSpeed > 1.2) || (!wantsReverse && input.accelerate && forwardSpeed < -1.2)
        ? -Math.sign(longitudinalSpeed || 1) * Math.min(6200, Math.abs(longitudinalSpeed) * 3200)
        : 0;
      const longitudinalForce = Math.max(
        -frictionLimit,
        Math.min(frictionLimit, driveForce + brakeForce),
      );
      this.chassis.addForceAtPoint(
        {
          x: wheelForward.x * longitudinalForce + wheelRight.x * lateralForce,
          y: wheelForward.y * longitudinalForce + wheelRight.y * lateralForce,
          z: wheelForward.z * longitudinalForce + wheelRight.z * lateralForce,
        },
        contact,
        true,
      );
    }

    if (input.brake && groundedWheels === 0) {
      this.chassis.addForce({ x: -linearVelocity.x * 250, y: 0, z: -linearVelocity.z * 250 }, true);
    }

    this.world.step();
    if (this.chassis.translation().y < this.floor) this.reset();
  }

  update(frameDelta: number, input: DrivingInput): VehicleState {
    this.accumulator += Math.min(frameDelta, 0.1);
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 6) {
      this.previousPosition = { ...this.currentPosition };
      this.previousRotation = { ...this.currentRotation };
      this.simulateStep(input);
      this.captureCurrent();
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === 6 && this.accumulator >= FIXED_DT) this.accumulator = 0;

    const alpha = this.accumulator / FIXED_DT;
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
    const { x, y, z } = this.spawn;
    this.chassis.setTranslation({ x, y: y + 0.78, z }, true);
    this.chassis.setRotation(spawnRotation(this.spawn), true);
    this.chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steering = 0;
    this.accumulator = 0;
    this.captureCurrent();
    this.previousPosition = { ...this.currentPosition };
    this.previousRotation = { ...this.currentRotation };
  }

  dispose() {
    this.world.free();
  }
}
