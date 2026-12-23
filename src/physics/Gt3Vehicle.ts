import RAPIER from '@dimforge/rapier3d-compat';
import type { Track, TrackNode } from '../tracks/Track';
import {
  alongGround, createSurroundings, rotateVector, VehicleBody,
  type DrivetrainState, type DrivingInput, type VehicleState,
} from './VehicleBody';

const FIXED_DT = 1 / 120;
const GRAVITY = 9.81;

/** Referência: carros da categoria têm 1.200 a 1.300 kg e 500 a 600 cv. */
export const GT3 = {
  mass: 1300,
  /** Centro de massa em relação ao meio da carroceria: baixo e um pouco atrás. */
  centreOfMass: { x: 0, y: -0.24, z: 0.07 },
  wheelRadius: 0.36,
  suspension: { rest: 0.113, travel: 0.16, spring: 80000, damper: 6500 },
  tyre: {
    front: 1.5,
    rear: 1.62,
    /** Perda de aderência relativa quando a carga dobra. */
    loadSensitivity: 0.09,
    /** Ângulo de deriva do pico, em radianos (cerca de 7 graus). */
    peakSlip: 0.125,
    shape: 1.35,
    kerb: 0.93,
    grass: 0.42,
  },
  aero: { downforce: 2.1, drag: 0.72, balanceZ: 0.12 },
  engine: {
    peakTorque: 555, efficiency: 0.92, idle: 1100, launch: 4200, redline: 8000, shiftUp: 7750, shiftDown: 6500,
    curve: [[1000, 0.5], [3000, 0.74], [4500, 0.92], [6000, 1], [7000, 0.985], [8000, 0.9], [8300, 0]],
  },
  /** Velocidade de cada marcha no limite de giro, em km/h. */
  gearTops: [95, 135, 172, 208, 243, 282],
  shiftSeconds: 0.07,
  brakes: { front: 10500, rear: 7000 },
  maxSteer: 0.42,
};

const WHEELS = [
  { x: -0.82, y: -0.25, z: -1.35, front: true },
  { x: 0.82, y: -0.25, z: -1.35, front: true },
  { x: -0.82, y: -0.25, z: 1.35, front: false },
  { x: 0.82, y: -0.25, z: 1.35, front: false },
];
const WHEELBASE = 2.7;
/** Curso com o carro parado: referência para o desenho das rodas. */
const STATIC_COMPRESSION = (GT3.mass * GRAVITY) / 4 / GT3.suspension.spring;
const STATIC_LOAD = (GT3.mass * GRAVITY) / 4;
const KERB_CURVATURE = 1 / 130;
const KERB_WIDTH = 1.4;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const approach = (value: number, target: number, step: number) =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step);

function torqueAt(rpm: number) {
  const { curve, peakTorque } = GT3.engine;
  let i = 1;
  while (i < curve.length - 1 && curve[i][0] < rpm) i++;
  const [r0, t0] = curve[i - 1], [r1, t1] = curve[i];
  return peakTorque * (t0 + (t1 - t0) * clamp((rpm - r0) / (r1 - r0), 0, 1));
}

/** Radianos do motor por metro percorrido, em cada marcha. */
const GEARING = GT3.gearTops.map((kmh) => (GT3.engine.redline * Math.PI) / 30 / (kmh / 3.6));

/**
 * GT3 com motor, câmbio automático de 6 marchas, aerodinâmica e pneus que
 * perdem aderência aos poucos depois do limite. ABS e controle de tração
 * ficam sempre ligados.
 */
export class Gt3Vehicle extends VehicleBody {
  private readonly nodes: TrackNode[];
  private readonly drivetrain: DrivetrainState = { rpm: GT3.engine.idle, gear: 1, throttle: 0, tyreSlip: 0 };
  private readonly wheelTravel = [0, 0, 0, 0];
  private brakePedal = 0;
  private shiftTimer = 0;

  static async create(track: Track): Promise<Gt3Vehicle> {
    return new Gt3Vehicle(await createSurroundings(track, FIXED_DT), track);
  }

  private constructor(surroundings: Awaited<ReturnType<typeof createSurroundings>>, track: Track) {
    const { mass, centreOfMass } = GT3;
    super(surroundings, track, FIXED_DT,
      RAPIER.RigidBodyDesc.dynamic().setLinearDamping(0).setAngularDamping(0.5).setCanSleep(false).setCcdEnabled(true),
      RAPIER.ColliderDesc.cuboid(0.98, 0.43, 2.2)
        .setMassProperties(mass, centreOfMass, { x: mass * 1.55, y: mass * 1.65, z: mass * 0.36 }, { x: 0, y: 0, z: 0, w: 1 })
        .setFriction(0.45)
        .setRestitution(0.02),
    );
    this.nodes = track.nodes;
  }

  override update(frameDelta: number, input: DrivingInput): VehicleState {
    const state = super.update(frameDelta, input);
    return { ...state, drivetrain: { ...this.drivetrain }, wheelTravel: this.wheelTravel };
  }

  override reset() {
    super.reset();
    Object.assign(this.drivetrain, { rpm: GT3.engine.idle, gear: 1, throttle: 0, tyreSlip: 0 });
    this.brakePedal = 0;
    this.shiftTimer = 0;
  }

  /** Fora do asfalto: as zebras das curvas seguram quase como a pista. */
  private vergeGrip(x: number, z: number) {
    let best = Infinity, nearest = this.nodes[0];
    for (const node of this.nodes) {
      const distance = (node.x - x) ** 2 + (node.z - z) ** 2;
      if (distance < best) { best = distance; nearest = node; }
    }
    const lateral = (x - nearest.x) * nearest.tz - (z - nearest.z) * nearest.tx;
    const beyond = lateral > 0 ? lateral - nearest.left : -lateral - nearest.right;
    return beyond < KERB_WIDTH && Math.abs(nearest.curvature) > KERB_CURVATURE ? GT3.tyre.kerb : GT3.tyre.grass;
  }

  /** Avança motor e câmbio; devolve a força total nas rodas traseiras. */
  private updateDrivetrain(input: DrivingInput, forwardSpeed: number) {
    const { engine, shiftSeconds } = GT3, state = this.drivetrain;
    const wantsThrottle = input.accelerate && !input.brake && !input.reverse;
    state.throttle = approach(state.throttle, wantsThrottle ? 1 : 0, FIXED_DT / (wantsThrottle ? 0.22 : 0.1));
    if (input.reverse && forwardSpeed <= 1.2) {
      state.gear = -1;
      state.rpm += (2500 + Math.abs(forwardSpeed) * 350 - state.rpm) * FIXED_DT * 8;
      return input.brake || forwardSpeed < -7.5 ? 0 : -5200;
    }
    if (state.gear < 1) state.gear = 1;
    const speed = Math.max(0, forwardSpeed);
    const rpmIn = (gear: number) => (speed * GEARING[gear - 1] * 30) / Math.PI;
    this.shiftTimer = Math.max(0, this.shiftTimer - FIXED_DT);
    if (this.shiftTimer === 0) {
      if (state.gear < GEARING.length && rpmIn(state.gear) > engine.shiftUp) {
        state.gear++;
        this.shiftTimer = shiftSeconds;
      } else if (state.gear > 1 && rpmIn(state.gear - 1) < engine.shiftDown) {
        state.gear--;
        this.shiftTimer = shiftSeconds;
      }
    }
    // Embreagem: na arrancada o giro fica acima do que as rodas pedem.
    const slipping = engine.idle + (engine.launch - engine.idle) * state.throttle;
    const coupled = rpmIn(state.gear);
    const target = Math.max(coupled, state.gear === 1 ? slipping : engine.idle);
    state.rpm += (Math.min(target, engine.redline) - state.rpm) * Math.min(1, FIXED_DT * 25);
    const gearing = GEARING[state.gear - 1] * engine.efficiency;
    if (this.shiftTimer > 0) return 0;
    const drive = torqueAt(target) * state.throttle * gearing;
    // Freio-motor, só com as rodas girando.
    const drag = (1 - state.throttle) * (25 + 0.006 * coupled) * gearing * clamp(speed / 4, 0, 1);
    return drive - drag;
  }

  protected applyForces(input: DrivingInput) {
    const { suspension, tyre, aero, brakes } = GT3, chassis = this.chassis;
    chassis.resetForces(true);
    chassis.resetTorques(true);
    const position = chassis.translation(), rotation = chassis.rotation(), centre = chassis.worldCom();
    const velocity = chassis.linvel(), spin = chassis.angvel();
    const forward = rotateVector(rotation, { x: 0, y: 0, z: -1 });
    const right = rotateVector(rotation, { x: 1, y: 0, z: 0 });
    const up = rotateVector(rotation, { x: 0, y: 1, z: 0 });
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    const forwardSpeed = velocity.x * forward.x + velocity.y * forward.y + velocity.z * forward.z;

    // Volante: o fim do curso leva os pneus da frente pouco além do limite.
    const wheel = clamp(input.steering ?? (Number(input.right) - Number(input.left)), -1, 1);
    this.steering += (wheel - this.steering) * Math.min(1, FIXED_DT * 7);
    const available = tyre.front * (GRAVITY + (aero.downforce * speed * speed) / GT3.mass);
    const steerLimit = Math.min(GT3.maxSteer, (WHEELBASE * available) / Math.max(speed * speed, 1) + tyre.peakSlip * 0.95);
    const steerAngle = this.steering * steerLimit;

    const engineForce = this.updateDrivetrain(input, forwardSpeed);
    const opposing = (input.reverse && forwardSpeed > 1.2) || (input.accelerate && !input.reverse && forwardSpeed < -1.2);
    // Parado e sem pedal, o freio segura o carro na rampa.
    const holding = !input.accelerate && !input.reverse && Math.abs(forwardSpeed) < 0.6;
    const braking = input.brake || opposing || holding;
    this.brakePedal = approach(this.brakePedal, braking ? 1 : 0, FIXED_DT / 0.12);

    // Aerodinâmica: arrasto e pressão que cresce com o quadrado da velocidade.
    const lift = -aero.downforce * forwardSpeed * forwardSpeed, drag = -aero.drag * speed;
    const aeroPoint = {
      x: centre.x - forward.x * (aero.balanceZ - GT3.centreOfMass.z),
      y: centre.y - forward.y * (aero.balanceZ - GT3.centreOfMass.z),
      z: centre.z - forward.z * (aero.balanceZ - GT3.centreOfMass.z),
    };
    chassis.addForceAtPoint({
      x: velocity.x * drag + up.x * lift, y: velocity.y * drag + up.y * lift, z: velocity.z * drag + up.z * lift,
    }, aeroPoint, true);

    let worstSlip = 0;
    WHEELS.forEach((spec, index) => {
      const anchor = rotateVector(rotation, spec);
      const origin = { x: position.x + anchor.x, y: position.y + anchor.y, z: position.z + anchor.z };
      const ray = new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 });
      const hit = this.world.castRayAndGetNormal(
        ray, suspension.rest + suspension.travel + GT3.wheelRadius, true, undefined, undefined, undefined, chassis,
      );
      const compression = hit
        ? clamp(suspension.rest - (hit.timeOfImpact - GT3.wheelRadius), -0.05, suspension.travel)
        : -0.05;
      this.wheelTravel[index] = compression - STATIC_COMPRESSION;
      if (!hit || compression <= 0) return;

      const contact = ray.pointAt(hit.timeOfImpact);
      const rx = contact.x - centre.x, ry = contact.y - centre.y, rz = contact.z - centre.z;
      const point = {
        x: velocity.x + spin.y * rz - spin.z * ry,
        y: velocity.y + spin.z * rx - spin.x * rz,
        z: velocity.z + spin.x * ry - spin.y * rx,
      };
      const normal = hit.normal.y < 0 ? { x: -hit.normal.x, y: -hit.normal.y, z: -hit.normal.z } : hit.normal;
      const closing = point.x * normal.x + point.y * normal.y + point.z * normal.z;
      const load = Math.max(0, compression * suspension.spring - closing * suspension.damper);
      if (load === 0) return;

      const angle = spec.front ? steerAngle : 0, c = Math.cos(angle), s = Math.sin(angle);
      const wheelForward = alongGround({
        x: forward.x * c + right.x * s, y: forward.y * c + right.y * s, z: forward.z * c + right.z * s,
      }, normal);
      const wheelRight = alongGround({
        x: right.x * c - forward.x * s, y: right.y * c - forward.y * s, z: right.z * c - forward.z * s,
      }, normal);
      const along = point.x * wheelForward.x + point.y * wheelForward.y + point.z * wheelForward.z;
      const across = point.x * wheelRight.x + point.y * wheelRight.y + point.z * wheelRight.z;

      const onRoad = hit.collider.handle === this.roadColliderHandle;
      const surface = onRoad ? 1 : this.vergeGrip(contact.x, contact.z);
      const friction = (spec.front ? tyre.front : tyre.rear) * surface
        * (1 - tyre.loadSensitivity * clamp(load / STATIC_LOAD - 1, -0.8, 3));
      const limit = load * friction;

      // Lateral: sobe até o pico de deriva e cai devagar depois dele.
      const slip = Math.atan2(across, Math.max(Math.abs(along), 3));
      const stiffness = Math.tan(Math.PI / 2 / tyre.shape) / tyre.peakSlip;
      let lateral = -limit * Math.sin(tyre.shape * Math.atan(stiffness * slip));
      // Em baixa velocidade, a força não pode inverter o movimento em um passo.
      const stopping = (GT3.mass / 4) * 0.5 / FIXED_DT;
      lateral = clamp(lateral, -Math.abs(across) * stopping, Math.abs(across) * stopping);

      // Longitudinal: ABS e controle de tração mantêm a soma dentro do limite.
      const drive = spec.front ? 0 : engineForce / 2;
      const brakeForce = (spec.front ? brakes.front : brakes.rear) * this.brakePedal;
      const rolling = load * (surface === tyre.grass ? 0.12 : 0.013);
      const resist = Math.min(brakeForce + rolling, Math.abs(along) * stopping);
      const wanted = drive - Math.sign(along) * resist;
      const cornering = Math.min(0.97, Math.abs(lateral) / limit);
      const reserve = limit * 0.96 * Math.sqrt(1 - cornering * cornering * (spec.front ? 0.8 : 0.92));
      const longitudinal = clamp(wanted, -reserve, reserve);
      lateral *= Math.sqrt(Math.max(0, 1 - (longitudinal / limit) ** 2));

      if (speed > 3) {
        const demand = Math.max(Math.abs(slip) / tyre.peakSlip, Math.min(1, Math.abs(wanted) / limit));
        worstSlip = Math.max(worstSlip, Math.min(1, demand / 2));
      }
      chassis.addForceAtPoint({
        x: normal.x * load + wheelForward.x * longitudinal + wheelRight.x * lateral,
        y: normal.y * load + wheelForward.y * longitudinal + wheelRight.y * lateral,
        z: normal.z * load + wheelForward.z * longitudinal + wheelRight.z * lateral,
      }, contact, true);
    });
    this.drivetrain.tyreSlip += (worstSlip - this.drivetrain.tyreSlip) * Math.min(1, FIXED_DT * 20);
  }
}
