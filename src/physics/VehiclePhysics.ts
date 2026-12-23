import RAPIER from '@dimforge/rapier3d-compat';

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

export class VehiclePhysics {
  private readonly world: RAPIER.World;
  private readonly chassis: RAPIER.RigidBody;
  private readonly roadColliderHandle: number;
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
  ) {
    this.world = world;
    this.chassis = chassis;
    this.roadColliderHandle = roadColliderHandle;
    this.captureCurrent();
    this.previousPosition = { ...this.currentPosition };
    this.previousRotation = { ...this.currentRotation };
  }

  static async create(
    roadVertices: number[],
    roadIndices: number[],
    trackRadiusX: number,
    trackRadiusZ: number,
    roadWidth: number,
  ): Promise<VehiclePhysics> {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = FIXED_DT;
    world.numSolverIterations = 8;

    const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(110, 0.15, 110).setTranslation(0, -0.15, 0),
      groundBody,
    );

    const roadBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const roadCollider = world.createCollider(
      RAPIER.ColliderDesc.trimesh(new Float32Array(roadVertices), new Uint32Array(roadIndices))
        .setFriction(1.15),
      roadBody,
    );

    // Barreiras físicas nas duas bordas do circuito.
    const barrierBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const segments = 120;
    for (const side of [-1, 1]) {
      const rx = trackRadiusX + side * (roadWidth / 2 + 0.62);
      const rz = trackRadiusZ + side * (roadWidth / 2 + 0.62);
      for (let i = 0; i < segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const next = ((i + 1) / segments) * Math.PI * 2;
        const x = Math.cos(angle) * rx;
        const z = Math.sin(angle) * rz;
        const nx = Math.cos(next) * rx;
        const nz = Math.sin(next) * rz;
        const dx = nx - x;
        const dz = nz - z;
        const length = Math.hypot(dx, dz);
        const midX = (x + nx) / 2;
        const midZ = (z + nz) / 2;
        // O eixo X do bloco acompanha a tangente, igual à barreira desenhada.
        const angleY = Math.atan2(-dz, dx);
        const collider = RAPIER.ColliderDesc.cuboid(length / 2 + 0.08, 0.48, 0.28)
          .setTranslation(midX, 0.48, midZ)
          .setRotation({ x: 0, y: Math.sin(angleY / 2), z: 0, w: Math.cos(angleY / 2) })
          .setFriction(0.9);
        world.createCollider(collider, barrierBody);
      }
    }

    const startAngle = Math.PI * 1.5;
    const startX = Math.cos(startAngle) * trackRadiusX;
    const startZ = Math.sin(startAngle) * trackRadiusZ;
    const heading = { x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
    const chassis = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(startX, 0.78, startZ)
        .setRotation(heading)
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

    return new VehiclePhysics(world, chassis, roadCollider.handle);
  }

  private captureCurrent() {
    const p = this.chassis.translation();
    const q = this.chassis.rotation();
    this.currentPosition = { x: p.x, y: p.y, z: p.z };
    this.currentRotation = { x: q.x, y: q.y, z: q.z, w: q.w };
    const v = this.chassis.linvel();
    const forward = rotateVector(q, { x: 0, y: 0, z: -1 });
    this.speed = (v.x * forward.x + v.z * forward.z) * 3.6;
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
    const speedMs = Math.hypot(linearVelocity.x, linearVelocity.z);
    const forwardSpeed = linearVelocity.x * forward.x + linearVelocity.z * forward.z;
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
      const springForce = Math.max(0, compression * 24000 - pointVelocity.y * 3000);
      this.chassis.addForceAtPoint({ x: 0, y: springForce, z: 0 }, contact, true);

      let wheelForward = forward;
      let wheelRight = right;
      if (wheel.front) {
        const c = Math.cos(steerAngle), s = Math.sin(steerAngle);
        wheelForward = {
          x: forward.x * c + right.x * s,
          y: 0,
          z: forward.z * c + right.z * s,
        };
        wheelRight = {
          x: right.x * c - forward.x * s,
          y: 0,
          z: right.z * c - forward.z * s,
        };
      }

      const longitudinalSpeed =
        pointVelocity.x * wheelForward.x + pointVelocity.z * wheelForward.z;
      const lateralSpeed = pointVelocity.x * wheelRight.x + pointVelocity.z * wheelRight.z;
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
      const brakeForce = input.brake || (wantsReverse && forwardSpeed > 1.2) || (!wantsReverse && input.accelerate && forwardSpeed < -1.2)
        ? -Math.sign(longitudinalSpeed || 1) * Math.min(6200, Math.abs(longitudinalSpeed) * 3200)
        : 0;
      const longitudinalForce = Math.max(
        -frictionLimit,
        Math.min(frictionLimit, driveForce + brakeForce),
      );
      this.chassis.addForceAtPoint(
        {
          x: wheelForward.x * longitudinalForce + wheelRight.x * lateralForce,
          y: 0,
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
    const startAngle = Math.PI * 1.5;
    this.chassis.setTranslation(
      { x: Math.cos(startAngle) * 34, y: 0.78, z: Math.sin(startAngle) * 21 },
      true,
    );
    this.chassis.setRotation({ x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }, true);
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
