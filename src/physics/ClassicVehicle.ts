import RAPIER from '@dimforge/rapier3d-compat';
import type { Track } from '../tracks/Track';
import { alongGround, createSurroundings, rotateVector, VehicleBody, type DrivingInput } from './VehicleBody';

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

/**
 * Acerto do primeiro carro do jogo (até a v0.8.1), guardado para comparação.
 * Abre com `?carro=antigo` no endereço.
 */
export class ClassicVehicle extends VehicleBody {
  static async create(track: Track): Promise<ClassicVehicle> {
    return new ClassicVehicle(await createSurroundings(track, FIXED_DT), track, FIXED_DT,
      RAPIER.RigidBodyDesc.dynamic()
        .setLinearDamping(0.08)
        .setAngularDamping(1.4)
        .setCanSleep(false),
      RAPIER.ColliderDesc.cuboid(0.98, 0.43, 2.02)
        .setMass(850)
        .setFriction(0.8)
        .setRestitution(0.02),
    );
  }

  protected applyForces(input: DrivingInput) {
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
  }
}
