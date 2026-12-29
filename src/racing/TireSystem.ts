// Sistema de pneus: temperatura, desgaste e grip por distância da linha.
// Só usado no Campeonato GT3.

export interface TireState {
  temp: number;      // °C
  wear: number;      // 0-1 (1 = novo)
}

const IDEAL_MIN = 70;
const IDEAL_MAX = 95;
const COLD = 40;

export class TireSystem {
  readonly tires: TireState[] = [
    { temp: COLD, wear: 1 },
    { temp: COLD, wear: 1 },
    { temp: COLD, wear: 1 },
    { temp: COLD, wear: 1 },
  ];

  private linePoints: { x: number; z: number }[] = [];
  setLine(points: { x: number; z: number }[]) {
    this.linePoints = points;
  }

  reset() {
    for (const t of this.tires) {
      t.temp = COLD;
      t.wear = 1;
    }
  }

  /** Atualiza temperatura e desgaste. slip = 0-1, brake = 0-1, speed = m/s */
  update(dt: number, slip: number, brake: number, speed: number) {
    const heat = slip * 18 + brake * 6;
    const cool = speed * 0.12;
    for (const t of this.tires) {
      t.temp = Math.max(30, Math.min(130, t.temp + (heat - cool) * dt));
      const wearRate = 0.0012 * (1 + slip * 3);
      t.wear = Math.max(0.3, t.wear - wearRate * dt);
    }
  }

  /** Multiplicador de grip por temperatura e desgaste (média dos 4). */
  gripFactor(): number {
    let sum = 0;
    for (const t of this.tires) {
      let tempFactor = 1;
      if (t.temp < IDEAL_MIN) tempFactor = 0.82 + (t.temp - 40) / (IDEAL_MIN - 40) * 0.18;
      else if (t.temp > IDEAL_MAX) tempFactor = 1 - (t.temp - IDEAL_MAX) / 40 * 0.12;
      const wearFactor = 0.88 + t.wear * 0.12;
      sum += tempFactor * wearFactor;
    }
    return sum / 4;
  }

  /** Redução de velocidade máxima por desgaste (0-1, 1 = sem redução). */
  speedFactor(): number {
    const avgWear = this.tires.reduce((s, t) => s + t.wear, 0) / 4;
    if (avgWear > 0.8) return 1;
    if (avgWear > 0.5) return 0.98 + (avgWear - 0.5) * 0.067;
    return 0.95 + (avgWear - 0.3) * 0.15;
  }

  /** Grip por distância da linha de corrida. x,z = posição do carro. */
  lineGrip(x: number, z: number): number {
    if (!this.linePoints.length) return 1;
    let best = Infinity;
    for (const p of this.linePoints) {
      const dx = x - p.x, dz = z - p.z;
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    const dist = Math.sqrt(best);
    if (dist < 1.5) return 1;
    if (dist < 4) return 1 - (dist - 1.5) * 0.03;
    if (dist < 8) return 0.925 - (dist - 4) * 0.025;
    return Math.max(0.7, 0.825 - (dist - 8) * 0.015);
  }
}
