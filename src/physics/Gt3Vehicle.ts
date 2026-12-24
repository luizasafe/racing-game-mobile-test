import RAPIER from '@dimforge/rapier3d-compat';
import { FriendVehicle } from './FriendVehicle';
import type { RoadGrip } from '../racing/roadGrip';
import type { Track, TrackNode } from '../tracks/Track';
import {
  alongGround, createSurroundings, rotateVector, VehicleBody,
  type DrivetrainState, type DrivingInput, type VehicleState, type WheelContact,
} from './VehicleBody';

const FIXED_DT = 1 / 120;
const GRAVITY = 9.81;

/**
 * Referência mecânica: Mercedes-AMG GT3. V8 6.3 aspirado dianteiro, câmbio
 * sequencial de 6 marchas junto ao eixo traseiro, 550 cv a 7.300 rpm, 650 Nm a
 * 4.800 rpm, 1.285 kg, ABS e controle de tração. Fontes: hauptracingteam.de e
 * mercedes-amg.com. O que o fabricante não publica (relações de marcha, giro
 * máximo, distribuição de peso, aerodinâmica e pneus) é estimativa, conferida
 * pelo tempo de volta real da categoria em Interlagos (1min33s8 em 2025).
 */
export const GT3 = {
  /** 1.285 kg mais o piloto. */
  mass: 1365,
  /** Baixo e atrás do meio: 47% do peso na frente, 53% atrás. */
  centreOfMass: { x: 0, y: -0.24, z: 0.08 },
  wheelRadius: 0.36,
  suspension: { height: 0.073, travel: 0.16, spring: 110000, damper: 7500 },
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
    peakTorque: 650, efficiency: 0.9, idle: 1100, launch: 4000, redline: 7700, shiftUp: 7500, shiftDown: 6000,
    curve: [[1000, 0.6], [2500, 0.8], [3800, 0.95], [4800, 1], [5800, 0.97], [6600, 0.89], [7300, 0.815], [7700, 0.73], [7900, 0]],
  },
  /** Velocidade de cada marcha no limite de giro, em km/h. */
  gearTops: [104, 140, 177, 214, 252, 292],
  shiftSeconds: 0.08,
  brakes: { front: 10500, rear: 7000 },
  maxSteer: 0.42,
};

/**
 * Setas: quanto o comando anda por segundo ao segurar. Devagar é quase
 * imediato; em alta velocidade entra aos poucos, para um toque curto ser só
 * uma correção. Soltar ou inverter é sempre rápido.
 */
const ARROWS = { slowRate: 12, fastRate: 2.8, slowKmh: 60, fastKmh: 220, releaseRate: 10 };

/**
 * Ajuda de direção. `alone`: o máximo que ela vira sem o piloto, o bastante para
 * curvas abertas e correções. `together`: quanto vira quando o piloto vira para o
 * mesmo lado, e a parte do volante que deixa de ser dele. `against`: quanto da
 * força sobra quando o piloto quer ir para o outro lado.
 */
const STEERING_HELP = { alone: 0.3, together: 0.5, against: 0.5 };

const WHEELS = [
  { x: -0.82, y: -0.25, z: -1.35, front: true },
  { x: 0.82, y: -0.25, z: -1.35, front: true },
  { x: -0.82, y: -0.25, z: 1.35, front: false },
  { x: 0.82, y: -0.25, z: 1.35, front: false },
];
export const WHEELBASE = 2.7;
const STATIC_LOAD = (GT3.mass * GRAVITY) / 4;
/** Curso com o carro parado: referência para o desenho das rodas. */
const STATIC_COMPRESSION = STATIC_LOAD / GT3.suspension.spring;
const SUSPENSION_REST = GT3.suspension.height + STATIC_COMPRESSION;
const KERB_CURVATURE = 1 / 130;
const KERB_WIDTH = 1.4;

/**
 * Quando o pneu risca o chão e solta fumaça; só visual, não muda a aderência.
 * Os valores de deriva são múltiplos do pico. Em volta normal a traseira fica
 * abaixo de 0,8 e a dianteira, com o volante todo virado, abaixo de 1,7: passar
 * de `rear` ou `front` é perder o carro. `turning` vale com o freio no fundo.
 * `stop`: freada no fundo, de alta velocidade até quase parar, em m/s.
 */
const SLIDING = {
  rear: [1.1, 2.1], front: [1.9, 3], turning: [1.2, 1.8],
  stop: { from: 110 / 3.6, below: 50 / 3.6, amount: 0.6 },
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const ramp = (value: number, [low, high]: number[]) => clamp((value - low) / (high - low), 0, 1);
const approach = (value: number, target: number, step: number) =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step);

function torqueAt(rpm: number) {
  const { curve, peakTorque } = GT3.engine;
  let i = 1;
  while (i < curve.length - 1 && curve[i][0] < rpm) i++;
  const [r0, t0] = curve[i - 1], [r1, t1] = curve[i];
  return peakTorque * (t0 + (t1 - t0) * clamp((rpm - r0) / (r1 - r0), 0, 1));
}

/** Fim de curso do volante em cada velocidade: leva os pneus da frente pouco além do limite. */
export function steerLimitAt(speed: number, grip = 1) {
  const available = grip * GT3.tyre.front * (GRAVITY + (GT3.aero.downforce * speed * speed) / GT3.mass);
  return Math.min(GT3.maxSteer, (WHEELBASE * available) / Math.max(speed * speed, 1) + GT3.tyre.peakSlip * 0.95);
}

/** Soma a ajuda de direção ao volante do piloto. */
function helpSteering(wheel: number, help: number) {
  const { alone, together, against } = STEERING_HELP;
  const agrees = wheel * help > 0;
  const most = agrees ? alone + (together - alone) * Math.abs(wheel) : alone;
  const pull = clamp(help, -most, most);
  return wheel * (1 - together) + (wheel * help < 0 ? pull * against : pull);
}

/** Abaixo deste giro o modo manual reduz sozinho. */
const MANUAL_STALL_RPM = 2000;

/** Radianos do motor por metro percorrido, em cada marcha. */
const GEARING = GT3.gearTops.map((kmh) => (GT3.engine.redline * Math.PI) / 30 / (kmh / 3.6));

function gt3Collider() {
  const { mass, centreOfMass } = GT3;
  return RAPIER.ColliderDesc.cuboid(0.98, 0.43, 2.2)
    .setMassProperties(mass, centreOfMass, { x: mass * 1.55, y: mass * 1.65, z: mass * 0.36 }, { x: 0, y: 0, z: 0, w: 1 })
    .setFriction(0.45)
    .setRestitution(0.02);
}

/**
 * GT3 com motor, câmbio automático de 6 marchas, aerodinâmica e pneus que
 * perdem aderência aos poucos depois do limite. ABS e controle de tração
 * ficam sempre ligados.
 */
export class Gt3Vehicle extends VehicleBody {
  private readonly nodes: TrackNode[];
  private readonly drivetrain: DrivetrainState = { rpm: GT3.engine.idle, gear: 1, throttle: 0, tyreSlip: 0 };
  private readonly wheelTravel = [0, 0, 0, 0];
  private readonly wheels = WHEELS.map((): WheelContact => ({ x: 0, y: 0, z: 0, grounded: false, surface: 'road', slide: 0 }));
  private nearestNode = 0;
  private brakePedal = 0;
  /** Maior velocidade da freada em andamento, com o pedal no fundo; 0 sem freada. */
  private brakedFrom = 0;
  private shiftTimer = 0;
  /** Marcha manual: quem pilota pede as trocas com `shift`. */
  manualGearbox = false;
  private arrows = 0;

  static async create(track: Track): Promise<Gt3Vehicle> {
    return new Gt3Vehicle(await createSurroundings(track, FIXED_DT), track);
  }

  /** Outro GT3 no mesmo mundo, com a mesma física. Ele avança no `update` deste. */
  createCompanion(track: Track): Gt3Vehicle {
    const other = new Gt3Vehicle(this.surroundings, track);
    this.addCompanion(other);
    return other;
  }

  /** O carro de um amigo neste mundo, que segue as posições vindas da internet. */
  createFriend(track: Track): FriendVehicle {
    const friend = new FriendVehicle(this.surroundings, track, FIXED_DT, gt3Collider());
    this.addCompanion(friend);
    return friend;
  }

  private constructor(surroundings: Awaited<ReturnType<typeof createSurroundings>>, track: Track) {
    super(surroundings, track, FIXED_DT,
      RAPIER.RigidBodyDesc.dynamic().setLinearDamping(0).setAngularDamping(0.5).setCanSleep(false).setCcdEnabled(true),
      gt3Collider(),
    );
    this.nodes = track.nodes;
  }

  /** Pista seca ou molhada, para todos os carros deste mundo. */
  setGrip(grip: RoadGrip) {
    this.surroundings.grip = grip;
  }

  /** O pedal do freio está pressionado. */
  get braking() {
    return this.brakePedal > 0.1;
  }

  override read(): VehicleState {
    return {
      ...super.read(), steering: this.steering, drivetrain: { ...this.drivetrain }, wheelTravel: this.wheelTravel, wheels: this.wheels,
    };
  }

  override placeAt(place: Track['spawn'], speed: number) {
    super.placeAt(place, speed);
    Object.assign(this.drivetrain, { rpm: GT3.engine.idle, gear: 1, throttle: 0, tyreSlip: 0 });
    this.brakePedal = 0;
    this.shiftTimer = 0;
    this.arrows = 0;
  }

  /**
   * Troca pedida pelo piloto, só no modo manual. Reduzir é recusado quando o
   * motor passaria do giro máximo, como num câmbio sequencial de verdade.
   */
  shift(step: -1 | 1) {
    const state = this.drivetrain, gear = state.gear + step;
    if (!this.manualGearbox || state.gear < 1 || gear < 1 || gear > GEARING.length) return;
    const velocity = this.chassis.linvel();
    const speed = Math.hypot(velocity.x, velocity.z);
    if (step < 0 && (speed * GEARING[gear - 1] * 30) / Math.PI > GT3.engine.redline) return;
    state.gear = gear;
    this.shiftTimer = GT3.shiftSeconds;
  }

  /** Fora do asfalto: as zebras das curvas seguram quase como a pista. */
  private vergeGrip(x: number, z: number) {
    const { nodes } = this, count = nodes.length;
    const distance = (index: number) => (nodes[index].x - x) ** 2 + (nodes[index].z - z) ** 2;
    // O trecho mais próximo quase sempre é vizinho do anterior.
    let index = this.nearestNode;
    if (distance(index) > 40 * 40) {
      for (let i = 0; i < count; i++) if (distance(i) < distance(index)) index = i;
    }
    for (const step of [1, count - 1]) {
      while (distance((index + step) % count) < distance(index)) index = (index + step) % count;
    }
    this.nearestNode = index;
    const nearest = nodes[index];
    const lateral = (x - nearest.x) * nearest.tz - (z - nearest.z) * nearest.tx;
    const beyond = lateral > 0 ? lateral - nearest.left : -lateral - nearest.right;
    return beyond < KERB_WIDTH && Math.abs(nearest.curvature) > KERB_CURVATURE ? GT3.tyre.kerb : GT3.tyre.grass;
  }

  /** Avança motor e câmbio; devolve a força total nas rodas traseiras. */
  private updateDrivetrain(input: DrivingInput, forwardSpeed: number) {
    const { engine, shiftSeconds } = GT3, state = this.drivetrain;
    const wantsThrottle = input.accelerate && !input.brake && !input.reverse;
    state.throttle = approach(state.throttle, wantsThrottle ? Math.min(input.throttle ?? 1, input.assist?.throttle ?? 1) : 0, FIXED_DT / (wantsThrottle ? 0.22 : 0.1));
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
      if (this.manualGearbox) {
        // Só reduz sozinho quando o motor morreria, como ao parar o carro.
        if (state.gear > 1 && rpmIn(state.gear) < MANUAL_STALL_RPM) {
          state.gear--;
          this.shiftTimer = shiftSeconds;
        }
      } else if (state.gear < GEARING.length && rpmIn(state.gear) > engine.shiftUp) {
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
    const drag = (1 - state.throttle) * (35 + 0.009 * coupled) * gearing * clamp(speed / 4, 0, 1);
    return drive - drag;
  }

  /** Transforma as setas (liga/desliga) em um volante que gira progressivamente. */
  private updateArrows(input: DrivingInput, speed: number) {
    const target = Number(input.right) - Number(input.left);
    const { slowRate, fastRate, slowKmh, fastKmh, releaseRate } = ARROWS;
    const fast = clamp((speed * 3.6 - slowKmh) / (fastKmh - slowKmh), 0, 1);
    const returning = target === 0 || this.arrows * target < 0;
    const rate = returning ? releaseRate : slowRate + (fastRate - slowRate) * fast;
    // Ao inverter, primeiro volta ao centro e só então entra para o outro lado.
    this.arrows = approach(this.arrows, this.arrows * target < 0 ? 0 : target, rate * FIXED_DT);
    return this.arrows;
  }

  protected applyForces(input: DrivingInput) {
    const { suspension, tyre, aero, brakes } = GT3, chassis = this.chassis, { grip } = this.surroundings;
    chassis.resetForces(true);
    chassis.resetTorques(true);
    const position = chassis.translation(), rotation = chassis.rotation(), centre = chassis.worldCom();
    const velocity = chassis.linvel(), spin = chassis.angvel();
    const forward = rotateVector(rotation, { x: 0, y: 0, z: -1 });
    const right = rotateVector(rotation, { x: 1, y: 0, z: 0 });
    const up = rotateVector(rotation, { x: 0, y: 1, z: 0 });
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    const forwardSpeed = velocity.x * forward.x + velocity.y * forward.y + velocity.z * forward.z;

    // O giroscópio já é analógico; só as setas precisam da entrada progressiva.
    const pilot = clamp(input.steering ?? this.updateArrows(input, speed), -1, 1);
    const help = input.assist?.steering;
    const wheel = help === undefined ? pilot : helpSteering(pilot, help);
    this.steering += (wheel - this.steering) * Math.min(1, FIXED_DT * 7);
    const steerAngle = this.steering * steerLimitAt(speed, grip.road);

    const engineForce = this.updateDrivetrain(input, forwardSpeed);
    const opposing = (input.reverse && forwardSpeed > 1.2) || (input.accelerate && !input.reverse && forwardSpeed < -1.2);
    // Parado e sem pedal, o freio segura o carro na rampa.
    const holding = !input.accelerate && !input.reverse && Math.abs(forwardSpeed) < 0.6;
    const braking = input.brake || opposing || holding;
    // O gatilho dosa o freio; parar o carro e trocar de sentido usam o freio todo.
    const pedal = !braking ? 0 : opposing || holding ? 1 : input.brakeAmount ?? 1;
    this.brakePedal = approach(this.brakePedal, Math.max(pedal, input.assist?.brake ?? 0), FIXED_DT / 0.12);
    const flatOut = this.brakePedal > 0.98 && !holding;
    this.brakedFrom = flatOut ? Math.max(this.brakedFrom, speed) : 0;
    const { stop } = SLIDING;
    const lockedStop = this.brakedFrom > stop.from && speed < stop.below && speed > 1 ? stop.amount : 0;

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
        ray, SUSPENSION_REST + suspension.travel + GT3.wheelRadius, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, chassis,
      );
      const compression = hit
        ? clamp(SUSPENSION_REST - (hit.timeOfImpact - GT3.wheelRadius), -0.05, suspension.travel)
        : -0.05;
      this.wheelTravel[index] = compression - STATIC_COMPRESSION;
      const footprint = this.wheels[index];
      footprint.grounded = false;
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
      const wetness = onRoad ? grip.road : surface === tyre.kerb ? grip.kerb : grip.grass;
      const friction = (spec.front ? tyre.front : tyre.rear) * surface * wetness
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
      const share = wanted * along > 0 ? grip.traction : 0.96;
      const reserve = limit * share * Math.sqrt(1 - cornering * cornering * (spec.front ? 0.8 : 0.92));
      const longitudinal = clamp(wanted, -reserve, reserve);
      lateral *= Math.sqrt(Math.max(0, 1 - (longitudinal / limit) ** 2));

      if (speed > 3) {
        const demand = Math.max(Math.abs(slip) / tyre.peakSlip, Math.min(1, Math.abs(wanted) / limit));
        worstSlip = Math.max(worstSlip, Math.min(1, demand / 2));
      }
      footprint.x = contact.x; footprint.y = contact.y; footprint.z = contact.z;
      footprint.grounded = true;
      footprint.surface = onRoad ? 'road' : surface === tyre.kerb ? 'kerb' : 'grass';
const drift = Math.abs(slip) / tyre.peakSlip;
      const sideways = speed > 4 ? ramp(drift, spec.front ? (flatOut ? SLIDING.turning : SLIDING.front) : SLIDING.rear) : 0;
      footprint.slide = Math.max(sideways, lockedStop);
      chassis.addForceAtPoint({
        x: normal.x * load + wheelForward.x * longitudinal + wheelRight.x * lateral,
        y: normal.y * load + wheelForward.y * longitudinal + wheelRight.y * lateral,
        z: normal.z * load + wheelForward.z * longitudinal + wheelRight.z * lateral,
      }, contact, true);
    });
    this.drivetrain.tyreSlip += (worstSlip - this.drivetrain.tyreSlip) * Math.min(1, FIXED_DT * 20);
  }
}

/** Quanto do limite teórico dos pneus o carro sustenta na prática. */
const USABLE_GRIP = 0.87;
const gripAt = (speed: number, grip = 1) =>
  grip * GT3.tyre.front * USABLE_GRIP * (GRAVITY + (GT3.aero.downforce * speed * speed) / GT3.mass);
const dragAt = (speed: number) => (GT3.aero.drag * speed * speed) / GT3.mass;

/**
 * Limites do GT3 em pista plana, para guias e pilotos automáticos.
 * Velocidade em m/s, acelerações em m/s².
 */
export const carLimits = {
  /** Velocidade máxima em reta plana, medida em simulação. */
  topSpeed: 280 / 3.6,
  cornering: gripAt,
  braking: (speed: number, grip = 1) =>
    Math.min(gripAt(speed, grip), (2 * (GT3.brakes.front + GT3.brakes.rear)) / GT3.mass) + dragAt(speed),
  acceleration(speed: number) {
    const gear = GT3.gearTops.findIndex((kmh) => (speed * 3.6) / kmh < GT3.engine.shiftUp / GT3.engine.redline);
    const gearing = GEARING[gear < 0 ? GEARING.length - 1 : gear];
    const rpm = Math.max(GT3.engine.launch, (speed * gearing * 30) / Math.PI);
    const engine = (torqueAt(rpm) * gearing * GT3.engine.efficiency) / GT3.mass;
    return Math.min(engine, gripAt(speed) * 0.62) - dragAt(speed);
  },
};
