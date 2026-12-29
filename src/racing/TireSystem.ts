// Sistema de pneus + freios: temperatura, desgaste, grip por linha.
// Só usado no Campeonato GT3.

export interface TireState {
  temp: number;
  wear: number;
}

export interface BrakeState {
  temp: number;
}

const IDEAL_MIN = 70;
const IDEAL_MAX = 95;
const START_TEMP = 55;

export class TireSystem {
  readonly tires: TireState[] = Array.from({ length: 4 }, () => ({ temp: START_TEMP, wear: 1 }));
  readonly brakes: BrakeState[] = Array.from({ length: 4 }, () => ({ temp: 40 }));

  private linePoints: { x: number; z: number }[] = [];
  private nearestIdx = 0;
  private frameCount = 0;

  setLine(points: { x: number; z: number }[]) {
    this.linePoints = points;
    this.nearestIdx = 0;
  }

  reset() {
    for (const t of this.tires) { t.temp = START_TEMP; t.wear = 1; }
    for (const b of this.brakes) b.temp = 40;
    this.frameCount = 0;
  }

  /** Atualiza pneus e freios. frontSlip/rearSlip = 0-1, brake = 0-1, speed = m/s */
  update(dt: number, frontSlip: number, rearSlip: number, brake: number, speed: number) {
    const slips = [frontSlip, frontSlip, rearSlip, rearSlip];
    for (let i = 0; i < 4; i++) {
      const slip = slips[i];
      const heat = slip * 22 + brake * 8 + (speed < 15 ? 4 : 0);
      const cool = speed * 0.08;
      const t = this.tires[i];
      t.temp = Math.max(35, Math.min(135, t.temp + (heat - cool) * dt));
      t.wear = Math.max(0.25, t.wear - 0.002 * (1 + slip * 4) * dt);
      // Freio: aquece com freada, esfria com vento
      const b = this.brakes[i];
      const brakeHeat = brake * 35 * (1 + speed * 0.01);
      const brakeCool = 8 + speed * 0.15;
      b.temp = Math.max(30, Math.min(800, b.temp + (brakeHeat - brakeCool) * dt));
    }
    this.frameCount++;
  }

  gripFactor(): number {
    let sum = 0;
    for (const t of this.tires) {
      let f = 1;
      if (t.temp < IDEAL_MIN) f = 0.75 + (t.temp - 35) / (IDEAL_MIN - 35) * 0.25;
      else if (t.temp > IDEAL_MAX) f = 1 - (t.temp - IDEAL_MAX) / 45 * 0.18;
      sum += f * (0.85 + t.wear * 0.15);
    }
    return sum / 4;
  }

  /** Eficiência do freio baseada na temperatura média. */
  brakeFactor(): number {
    const avg = this.brakes.reduce((s, b) => s + b.temp, 0) / 4;
    if (avg < 400) return 1;
    if (avg < 600) return 1 - (avg - 400) / 200 * 0.15;
    return Math.max(0.7, 0.85 - (avg - 600) / 200 * 0.15);
  }

  /** Só afeta velocidade máxima, não o grip. */
  speedFactor(): number {
    const avg = this.tires.reduce((s, t) => s + t.wear, 0) / 4;
    return avg > 0.75 ? 1 : 0.92 + avg * 0.107;
  }

  /** Grip por distância da linha. Cache do ponto mais próximo. */
  lineGrip(x: number, z: number): number {
    if (!this.linePoints.length) return 1;
    if (this.frameCount % 8 === 0) {
      let best = Infinity;
      for (let i = 0; i < this.linePoints.length; i++) {
        const p = this.linePoints[i];
        const d = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (d < best) { best = d; this.nearestIdx = i; }
      }
    }
    const p = this.linePoints[this.nearestIdx];
    const dist = Math.hypot(x - p.x, z - p.z);
    if (dist < 1.2) return 1;
    if (dist < 3.5) return 1 - (dist - 1.2) * 0.025;
    if (dist < 7) return 0.94 - (dist - 3.5) * 0.02;
    return Math.max(0.68, 0.87 - (dist - 7) * 0.012);
  }
}
