import { rotateVector, type AssistCommand, type VehicleState } from '../physics/VehicleBody';
import type { RacingLine } from './racingLine';

// Ajudas de pilotagem, cada uma com sua chave no menu. As duas seguem o mesmo
// traçado da linha de frenagem e só mexem nos comandos: aderência, freios e
// motor do carro são os mesmos com ou sem elas.

/** O freio automático olha este tanto à frente: é o tempo de o pedal encher. */
const BRAKE_LEAD_SECONDS = 0.2;
/** Fração da velocidade da linha: quem dirige raramente está no traçado exato. */
const SPEED_MARGIN = 0.92;
/** Excesso de velocidade, em m/s, que pede o freio todo. */
const FULL_BRAKE_EXCESS = 1.6;
/** Abaixo desta velocidade (m/s) o carro está manobrando: as ajudas não entram. */
const MIN_SPEED = 4;

export class DrivingAssists {
  autoBrake = false;
  steeringHelp = false;
  private nearest = -1;

  constructor(private readonly line: RacingLine, private readonly spacing: number) {}

  /** Nomes das ajudas ligadas, para o relatório da volta. */
  get active(): string[] {
    return [...(this.autoBrake ? ['freio automático'] : []), ...(this.steeringHelp ? ['direção'] : [])];
  }

  update(state: VehicleState): AssistCommand | undefined {
    const speed = state.speedKmh / 3.6;
    if ((!this.autoBrake && !this.steeringHelp) || speed < MIN_SPEED) return undefined;
    const { points } = this.line, count = points.length;
    const { x, z } = state.position;
    this.nearest = this.findNearest(x, z);
    const here = points[this.nearest], next = points[(this.nearest + 1) % count];
    const forward = rotateVector(state.rotation, { x: 0, y: 0, z: -1 });
    // Na contramão, seguir a linha só atrapalharia.
    if (forward.x * (next.x - here.x) + forward.z * (next.z - here.z) <= 0) return undefined;

    const command: AssistCommand = {};
    if (this.autoBrake) {
      const lead = Math.ceil((speed * BRAKE_LEAD_SECONDS) / this.spacing);
      let limit = Infinity;
      for (let i = 0; i <= lead; i++) limit = Math.min(limit, this.line.maxSpeed[(this.nearest + i) % count]);
      // Na reta livre não há o que frear, mesmo que o vácuo leve o carro além da velocidade final dele.
      const free = limit >= this.line.car.limits.topSpeed * 0.999;
      const excess = free ? -1 : speed - limit * SPEED_MARGIN;
      command.brake = Math.min(1, Math.max(0, excess / FULL_BRAKE_EXCESS));
      // Alivia o acelerador antes de frear, para não brigar com o freio.
      command.throttle = Math.min(1, Math.max(0, -excess));
    }
    if (this.steeringHelp) {
      // Mira em um ponto do traçado à frente e calcula o volante que leva até ele.
      const { car } = this.line, reach = 7 + speed * 0.45;
      const target = points[(this.nearest + Math.round(reach / this.spacing)) % count];
      const dx = target.x - x, dz = target.z - z;
      const sideways = dz * forward.x - dx * forward.z;
      const curvature = (2 * sideways) / Math.max(dx * dx + dz * dz, 1);
      command.steering = Math.min(1, Math.max(-1, (car.spec.wheelbase * curvature) / car.steerLimitAt(speed, this.line.grip)));
    }
    return command;
  }

  private findNearest(x: number, z: number) {
    const { points } = this.line, count = points.length;
    let best = -1, bestDistance = Infinity;
    const test = (i: number) => {
      const distance = (points[i].x - x) ** 2 + (points[i].z - z) ** 2;
      if (distance < bestDistance) { bestDistance = distance; best = i; }
    };
    if (this.nearest >= 0) for (let k = -30; k <= 30; k++) test((this.nearest + k + count) % count);
    if (bestDistance > 30 * 30) for (let i = 0; i < count; i++) test(i);
    return best;
  }
}
