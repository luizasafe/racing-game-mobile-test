import RAPIER from '@dimforge/rapier3d-compat';
import { ABS, CARS, pullAt, type CarModel } from './carSpecs';
import { FriendVehicle } from './FriendVehicle';
import type { RoadGrip } from '../racing/roadGrip';
import type { Track, TrackNode } from '../tracks/Track';
import {
  alongGround, createSurroundings, rotateVector, VehicleBody,
  type DrivetrainState, type DrivingInput, type VehicleMemory, type VehicleState, type WheelContact,
} from './VehicleBody';

const FIXED_DT = 1 / 120;
const NO_TURN = { x: 0, y: 0, z: 0, w: 1 };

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

const KERB_CURVATURE = 1 / 130;
const KERB_WIDTH = 1.4;
/** Asfalto das áreas de escape: pintado e sujo, segura menos que a pista. */
const RUNOFF_GRIP = 0.88;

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

/** Empurrão da ré, em m/s². */
const REVERSE_ACCELERATION = 5200 / 1365;

/**
 * Marcha longa demais, só no câmbio manual: abaixo de `from` (fração do giro em
 * que o automático reduz) o motor perde o fôlego, até sobrar `left` da força no
 * giro mínimo. Com as trocas no ponto certo, o giro não cai tanto.
 */
const LUGGING = { from: 0.85, left: 0.2 };

/** Soma a ajuda de direção ao volante do piloto. */
function helpSteering(wheel: number, help: number) {
  const { alone, together, against } = STEERING_HELP;
  const agrees = wheel * help > 0;
  const most = agrees ? alone + (together - alone) * Math.abs(wheel) : alone;
  const pull = clamp(help, -most, most);
  return wheel * (1 - together) + (wheel * help < 0 ? pull * against : pull);
}

function carCollider({ spec }: CarModel) {
  const { mass, centreOfMass, body: { halfSize, inertia: [ix, iy, iz] } } = spec;
  return RAPIER.ColliderDesc.cuboid(...halfSize)
    .setMassProperties(mass, centreOfMass, { x: mass * ix, y: mass * iy, z: mass * iz }, NO_TURN)
    .setFriction(0.45)
    .setRestitution(0.02);
}

/**
 * Carro com motor, câmbio automático, aerodinâmica e pneus que perdem aderência aos poucos depois do limite. ABS e controle de tração
 * ficam sempre ligados.
 */
export class Gt3Vehicle extends VehicleBody {
  /** Nasce GT3; `setCar` o transforma em outro carro. */
  private model = CARS.gt3;
  private readonly nodes: TrackNode[];
  private readonly drivetrain: DrivetrainState = { rpm: CARS.gt3.spec.engine.idle, gear: 1, throttle: 0, tyreSlip: 0 };
  private readonly wheelTravel = [0, 0, 0, 0];
  private readonly wheels = [0, 1, 2, 3].map((): WheelContact => ({ x: 0, y: 0, z: 0, grounded: false, surface: 'road', slide: 0 }));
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

  /** Outro carro igual no mesmo mundo, com a mesma física. Ele avança no `update` deste. */
  createCompanion(track: Track): Gt3Vehicle {
    const other = new Gt3Vehicle(this.surroundings, track);
    other.setCar(this.model);
    this.addCompanion(other);
    return other;
  }

  /** O carro de um amigo neste mundo, que segue as posições vindas da internet. */
  createFriend(track: Track): FriendVehicle {
    const friend = new FriendVehicle(this.surroundings, track, FIXED_DT, carCollider(CARS.gt3));
    this.addCompanion(friend);
    return friend;
  }

  private constructor(surroundings: Awaited<ReturnType<typeof createSurroundings>>, track: Track) {
    super(surroundings, track, FIXED_DT,
      RAPIER.RigidBodyDesc.dynamic().setLinearDamping(0).setAngularDamping(0.5).setCanSleep(false).setCcdEnabled(true),
      carCollider(CARS.gt3),
    );
    this.nodes = track.nodes;
  }

  get car() {
    return this.model;
  }

  /** Troca o carro, com a mesma física e no mesmo mundo; recoloque-o na pista em seguida. */
  setCar(model: CarModel) {
    if (model === this.model) return;
    this.model = model;
    const { mass, centreOfMass, body: { halfSize: [x, y, z], inertia: [ix, iy, iz] } } = model.spec;
    const collider = this.chassis.collider(0);
    collider.setHalfExtents({ x, y, z });
    collider.setMassProperties(mass, centreOfMass, { x: mass * ix, y: mass * iy, z: mass * iz }, NO_TURN);
    this.wheelTravel.fill(0);
  }

  /** Pista seca ou molhada, para todos os carros deste mundo. */
  setGrip(grip: RoadGrip) {
    this.surroundings.grip = grip;
  }

  /** Estado dos pneus e freios, por roda; 1 é novo. Quem muda é o `TyreSystem`, no campeonato. */
  readonly condition = { grip: [1, 1, 1, 1], brake: [1, 1, 1, 1], drag: 1 };
  /** Potência, em watts, que cada roda gasta raspando no chão e no freio. */
  readonly strain = { tyre: [0, 0, 0, 0], brake: [0, 0, 0, 0] };

  /** Pneus e freios novos, sem temperatura nem desgaste. */
  renewTyres() {
    this.condition.grip.fill(1);
    this.condition.brake.fill(1);
    this.condition.drag = 1;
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
    Object.assign(this.drivetrain, { rpm: this.model.spec.engine.idle, gear: 1, throttle: 0, tyreSlip: 0 });
    this.brakePedal = 0;
    this.shiftTimer = 0;
    this.arrows = 0;
  }

  override remember(): VehicleMemory {
    const body = super.remember();
    const drivetrain = { ...this.drivetrain }, wheelTravel = [...this.wheelTravel], wheels = this.wheels.map((wheel) => ({ ...wheel }));
    const { nearestNode, brakePedal, brakedFrom, shiftTimer, arrows } = this;
    return {
      ...body,
      restore: () => {
        body.restore();
        Object.assign(this, { nearestNode, brakePedal, brakedFrom, shiftTimer, arrows });
        Object.assign(this.drivetrain, drivetrain);
        Object.assign(this.wheelTravel, wheelTravel);
        this.wheels.forEach((wheel, i) => Object.assign(wheel, wheels[i]));
      },
    };
  }

  /**
   * Troca pedida pelo piloto, só no modo manual. Reduzir é recusado quando o
   * motor passaria do giro máximo, como num câmbio sequencial de verdade.
   */
  shift(step: -1 | 1) {
    const state = this.drivetrain, gear = state.gear + step, { gearing, spec } = this.model;
    if (!this.manualGearbox || state.gear < 1 || gear < 1 || gear > gearing.length) return;
    const velocity = this.chassis.linvel();
    const speed = Math.hypot(velocity.x, velocity.z);
    if (step < 0 && (speed * gearing[gear - 1] * 30) / Math.PI > spec.engine.redline) return;
    state.gear = gear;
    this.shiftTimer = spec.shiftSeconds;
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
    if (beyond < KERB_WIDTH && Math.abs(nearest.curvature) > KERB_CURVATURE) return this.model.spec.tyre.kerb;
    const escape = lateral > 0 ? nearest.escapeLeft : nearest.escapeRight;
    return escape && beyond < escape.paved ? RUNOFF_GRIP : this.model.spec.tyre.grass;
  }

  /** Avança motor e câmbio; devolve a força total nas rodas de tração. */
  private updateDrivetrain(input: DrivingInput, forwardSpeed: number) {
    const { spec: { engine, shiftSeconds, mass }, gearing: ratios, torqueAt } = this.model, state = this.drivetrain;
    const wantsThrottle = input.accelerate && !input.brake && !input.reverse;
    state.throttle = approach(state.throttle, wantsThrottle ? Math.min(input.throttle ?? 1, input.assist?.throttle ?? 1) : 0, FIXED_DT / (wantsThrottle ? 0.22 : 0.1));
    if (input.reverse && forwardSpeed <= 1.2) {
      state.gear = -1;
      state.rpm += (2500 + Math.abs(forwardSpeed) * 350 - state.rpm) * FIXED_DT * 8;
      return input.brake || forwardSpeed < -7.5 ? 0 : -REVERSE_ACCELERATION * mass;
    }
    if (state.gear < 1) state.gear = 1;
    const speed = Math.max(0, forwardSpeed);
    const rpmIn = (gear: number) => (speed * ratios[gear - 1] * 30) / Math.PI;
    this.shiftTimer = Math.max(0, this.shiftTimer - FIXED_DT);
    if (this.shiftTimer === 0) {
      if (this.manualGearbox) {
        // Só reduz sozinho quando o motor morreria, como ao parar o carro.
        if (state.gear > 1 && rpmIn(state.gear) < engine.stall) {
          state.gear--;
          this.shiftTimer = shiftSeconds;
        }
      } else if (state.gear < ratios.length && rpmIn(state.gear) > engine.shiftUp) {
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
    const gearing = ratios[state.gear - 1] * engine.efficiency;
    if (this.shiftTimer > 0) return 0;
    const breath = this.manualGearbox && state.gear > 1
      ? LUGGING.left + (1 - LUGGING.left) * ramp(coupled, [engine.stall, engine.shiftDown * LUGGING.from]) : 1;
    const drive = torqueAt(target) * breath * state.throttle * gearing * pullAt(this.model.spec, speed);
    // Freio-motor, só com as rodas girando. A parte de `liftOff` cresce com o giro (a marcha
    // curta segura mais) e some logo que se acelera: o acelerador parcial não muda.
    const lift = 1 - state.throttle;
    const holding = lift * (engine.friction[0] + engine.friction[1] * coupled) + lift ** 3 * engine.liftOff * coupled;
    const drag = holding * gearing * clamp(speed / 4, 0, 1);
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
    const { model } = this, { spec: car, suspensionRest, staticCompression, staticLoad } = model;
    const { suspension, tyre, aero, brakes, wheelRadius } = car, chassis = this.chassis, { grip } = this.surroundings;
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
    const steerAngle = this.steering * model.steerLimitAt(speed, grip.road);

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

    // Aerodinâmica: arrasto e pressão que cresce com o quadrado da velocidade. No vácuo, só o arrasto diminui.
    const wind = Math.max(0, speed - this.tow);
    const lift = -aero.downforce * forwardSpeed * forwardSpeed, drag = speed > 0 ? (-aero.drag * this.condition.drag * wind * wind) / speed : 0;
    const aeroPoint = {
      x: centre.x - forward.x * (aero.balanceZ - car.centreOfMass.z),
      y: centre.y - forward.y * (aero.balanceZ - car.centreOfMass.z),
      z: centre.z - forward.z * (aero.balanceZ - car.centreOfMass.z),
    };
    chassis.addForceAtPoint({
      x: velocity.x * drag + up.x * lift, y: velocity.y * drag + up.y * lift, z: velocity.z * drag + up.z * lift,
    }, aeroPoint, true);

    let worstSlip = 0;
    model.wheels.forEach((spec, index) => {
      const anchor = rotateVector(rotation, spec);
      const origin = { x: position.x + anchor.x, y: position.y + anchor.y, z: position.z + anchor.z };
      const ray = new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 });
      const hit = this.world.castRayAndGetNormal(
        ray, suspensionRest + suspension.travel + wheelRadius, true, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, chassis,
      );
      const compression = hit
        ? clamp(suspensionRest - (hit.timeOfImpact - wheelRadius), -0.05, suspension.travel)
        : -0.05;
      this.wheelTravel[index] = compression - staticCompression;
      const footprint = this.wheels[index];
      footprint.grounded = false;
      this.strain.tyre[index] = this.strain.brake[index] = 0;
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
      const wetness = onRoad || surface === RUNOFF_GRIP ? grip.road : surface === tyre.kerb ? grip.kerb : grip.grass;
      const friction = (spec.front ? tyre.front : tyre.rear) * surface * wetness * this.condition.grip[index]
        * (1 - tyre.loadSensitivity * clamp(load / staticLoad - 1, -0.8, 3));
      const limit = load * friction;

      // Lateral: sobe até o pico de deriva e cai devagar depois dele.
      const slip = Math.atan2(across, Math.max(Math.abs(along), 3));
      const stiffness = Math.tan(Math.PI / 2 / tyre.shape) / tyre.peakSlip;
      let lateral = -limit * Math.sin(tyre.shape * Math.atan(stiffness * slip));
      // Em baixa velocidade, a força não pode inverter o movimento em um passo.
      const stopping = (car.mass / 4) * 0.5 / FIXED_DT;
      lateral = clamp(lateral, -Math.abs(across) * stopping, Math.abs(across) * stopping);

      // Longitudinal: ABS e controle de tração mantêm a soma dentro do limite.
      const drive = spec.front === (car.driven === 'front') ? engineForce / 2 : 0;
      const brakeForce = (spec.front ? brakes.front : brakes.rear) * this.brakePedal * this.condition.brake[index];
      const rolling = load * (surface === tyre.grass ? 0.12 : tyre.rolling ?? 0.013);
      const resist = Math.min(brakeForce + rolling, Math.abs(along) * stopping);
      const wanted = drive - Math.sign(along) * resist;
      const cornering = Math.min(0.97, Math.abs(lateral) / limit);
      const share = wanted * along > 0 ? grip.traction : brakes.abs?.[spec.front ? 0 : 1] ?? ABS;
      const reserve = limit * share * Math.sqrt(1 - cornering * cornering * (spec.front ? 0.8 : 0.92));
      const longitudinal = clamp(wanted, -reserve, reserve);
      lateral *= Math.sqrt(Math.max(0, 1 - (longitudinal / limit) ** 2));

      // Tração e freada também raspam: até uns 10% da velocidade, no limite do pneu.
      const pushing = Math.abs(longitudinal);
      this.strain.tyre[index] = Math.abs(lateral * across) + (0.1 * pushing * pushing * Math.abs(along)) / limit;
      this.strain.brake[index] = wanted * along < 0 ? Math.min(brakeForce, pushing) * Math.abs(along) : 0;

      if (speed > 3) {
        const demand = Math.max(Math.abs(slip) / tyre.peakSlip, Math.min(1, Math.abs(wanted) / limit));
        worstSlip = Math.max(worstSlip, Math.min(1, demand / 2));
      }
      footprint.x = contact.x; footprint.y = contact.y; footprint.z = contact.z;
      footprint.grounded = true;
      footprint.surface = onRoad || surface === RUNOFF_GRIP ? 'road' : surface === tyre.kerb ? 'kerb' : 'grass';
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
