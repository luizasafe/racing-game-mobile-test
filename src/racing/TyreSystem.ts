import type { Gt3Vehicle } from '../physics/Gt3Vehicle';
import type { VehicleState } from '../physics/VehicleBody';
import type { LinePoint } from './racingLine';

// Pneus e freios do Campeonato GT3, roda por roda: esquentam com o trabalho que a
// física mede em cada roda e esfriam com o vento. Valores ajustados em voltas
// simuladas: em ritmo normal o pneu trabalha na faixa boa e o freio não perde força.

export interface TyreState { temp: number; /** Vida: 1 é novo, 0 é gasto. */ life: number }

/** Temperaturas em °C. Fora de `good`, a aderência cai até sobrar `coldGrip` ou `hotGrip`. */
const DRY = { start: 65, good: [62, 115], cold: 25, coldGrip: 0.93, burnt: 155, hotGrip: 0.9 };
/** O pneu de chuva é mais macio e trabalha mais frio. */
const WET = { ...DRY, start: 45, good: [36, 90], cold: 12, burnt: 130 };

const AIR = 28;
const MAX_TYRE = 160;
/** Joules que esquentam em 1 °C o pneu da frente e o de trás, e quanto ele perde por segundo: parado e a mais por m/s. */
const TYRE_HEAT = [3500, 5500], TYRE_COOLING = [0.012, 0.0006];
/**
 * Joules por metro de volta que gastam um pneu novo por inteiro, da frente e de trás: um jogo dura
 * cerca de 13 voltas em ritmo forte em qualquer pista. Passando do ponto de calor, gasta mais rápido.
 */
const TYRE_LIFE = [2600, 4300], OVERHEATED_WEAR = 1.2;
/**
 * Acima de `from` de vida não se sente nada; daí até zero, a aderência cai até perder `front`
 * e `rear`. Atrás perde mais: o carro solta um pouco na saída das curvas.
 */
const WORN_GRIP = { from: 0.5, front: 0.08, rear: 0.1, shape: 1 };
/** Pneu no fim da vida também prende um pouco o carro na reta: parte a mais do arrasto. */
const WORN_DRAG = 0.1;

const BRAKE_START = 150, MAX_BRAKE = 900;
/** Disco da frente e de trás. */
const BRAKE_HEAT = [1900, 1500], BRAKE_COOLING = [0.012, 0.0011];
/** O freio perde força aos poucos a partir de `from`, até sobrar `left` em `to`. */
const FADE = { from: 560, to: 850, left: 0.7 };

/** Fora do traçado há sujeira: a partir de `from` metros, até perder `lost` em `to`. */
const OFF_LINE = { from: 2, to: 6, lost: 0.04 };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export class TyreSystem {
  readonly tyres: TyreState[] = Array.from({ length: 4 }, () => ({ temp: DRY.start, life: 1 }));
  /** Temperatura de cada disco. */
  readonly brakes = [BRAKE_START, BRAKE_START, BRAKE_START, BRAKE_START];
  private range = DRY;
  private nearest = 0;
  /** Comprimento da volta, em metros. */
  private readonly lap: number;

  constructor(private readonly line: readonly LinePoint[]) {
    this.lap = line.reduce((sum, { x, z }, i) => sum + Math.hypot(x - line.at(i - 1)!.x, z - line.at(i - 1)!.z), 0);
  }

  /** Pneus e freios para a pista seca ou molhada: novos, ou com a vida que sobrou em `used`. */
  reset(wet: boolean, used?: readonly number[]) {
    this.range = wet ? WET : DRY;
    this.tyres.forEach((tyre, i) => Object.assign(tyre, { temp: this.range.start, life: clamp(used?.[i] ?? 1, 0, 1) }));
    this.brakes.fill(BRAKE_START);
  }

  remember(): () => void {
    const tyres = this.tyres.map((tyre) => ({ ...tyre })), brakes = [...this.brakes];
    return () => {
      this.tyres.forEach((tyre, i) => Object.assign(tyre, tyres[i]));
      this.brakes.splice(0, 4, ...brakes);
    };
  }

  /** Avança com o que as rodas fizeram e devolve ao carro o quanto cada uma segura. */
  update(delta: number, vehicle: Gt3Vehicle, { speedKmh, position }: VehicleState) {
    const speed = Math.abs(speedKmh) / 3.6, { strain, condition, car: { spec: { tyre: { wear = 1, heat = 1 } } } } = vehicle;
    const clean = this.lineGrip(position.x, position.z);
    this.tyres.forEach((tyre, i) => {
      const axle = i < 2 ? 0 : 1;
      const cooling = TYRE_COOLING[0] + TYRE_COOLING[1] * speed;
      tyre.temp = clamp(tyre.temp + ((strain.tyre[i] * heat) / TYRE_HEAT[axle] - cooling * (tyre.temp - AIR)) * delta, AIR, MAX_TYRE);
      const burning = tyre.temp > this.range.good[1] ? OVERHEATED_WEAR : 1;
      tyre.life = Math.max(0, tyre.life - (strain.tyre[i] * wear * burning * delta) / (TYRE_LIFE[axle] * this.lap));
      condition.grip[i] = clean * this.tyreGrip(tyre, axle);

      const wind = BRAKE_COOLING[0] + BRAKE_COOLING[1] * speed;
      const warmth = strain.brake[i] / BRAKE_HEAT[axle];
      this.brakes[i] = clamp(this.brakes[i] + (warmth - wind * (this.brakes[i] - AIR)) * delta, AIR, MAX_BRAKE);
    });
    // Por eixo: um disco mais quente que o outro não puxa o carro para o lado.
    for (const i of [0, 2]) {
      const temp = (this.brakes[i] + this.brakes[i + 1]) / 2;
      condition.brake[i] = condition.brake[i + 1] = 1 - (1 - FADE.left) * clamp((temp - FADE.from) / (FADE.to - FADE.from), 0, 1);
    }
    const life = this.tyres.reduce((sum, tyre) => sum + tyre.life, 0) / 4;
    condition.drag = 1 + WORN_DRAG * (1 - life);
  }

  /** Vida de cada pneu, arredondada, para guardar. */
  get lives() {
    return this.tyres.map(({ life }) => Math.round(life * 1000) / 1000);
  }

  /** Vida do pneu mais gasto. */
  get worstLife() {
    return Math.min(...this.tyres.map(({ life }) => life));
  }

  /** De 0 a 1: quanto o pneu mais quente passou da faixa boa. */
  get overheat() {
    const { good: [, high], burnt } = this.range;
    return clamp((Math.max(...this.tyres.map(({ temp }) => temp)) - high) / (burnt - high), 0, 1);
  }

  /** Para as cores do painel, sem degraus: 0 é frio, 1 é bom, 2 é quente e 3 é quente demais. */
  heatOf({ temp }: TyreState) {
    const [low, high] = this.range.good;
    const share = (from: number, to: number) => clamp((temp - from) / (to - from), 0, 1);
    return share(low - 20, low) + share(high - 10, high + 5) + share(high + 5, high + 25);
  }

  brakeHeatOf(temp: number) {
    return temp > FADE.from ? 'hot' : temp > 350 ? 'warm' : 'good';
  }

  private tyreGrip({ temp, life }: TyreState, axle: number) {
    const { good: [low, high], cold, coldGrip, burnt, hotGrip } = this.range;
    const heat = 1 - (1 - coldGrip) * clamp((low - temp) / (low - cold), 0, 1) - (1 - hotGrip) * clamp((temp - high) / (burnt - high), 0, 1);
    const worn = Math.max(0, 1 - life / WORN_GRIP.from) ** WORN_GRIP.shape;
    return heat * (1 - (axle ? WORN_GRIP.rear : WORN_GRIP.front) * worn);
  }

  /** Distância de lado até o traçado; o ponto mais perto quase sempre é vizinho do anterior. */
  private lineGrip(x: number, z: number) {
    const { line } = this, count = line.length;
    const distance = (i: number) => (line[i].x - x) ** 2 + (line[i].z - z) ** 2;
    let index = this.nearest;
    if (distance(index) > 40 * 40) {
      for (let i = 0; i < count; i++) if (distance(i) < distance(index)) index = i;
    }
    for (const step of [1, count - 1]) {
      while (distance((index + step) % count) < distance(index)) index = (index + step) % count;
    }
    this.nearest = index;
    const a = line[(index + count - 1) % count], b = line[(index + 1) % count];
    const dx = b.x - a.x, dz = b.z - a.z;
    const lateral = Math.abs((x - line[index].x) * dz - (z - line[index].z) * dx) / Math.hypot(dx, dz);
    return 1 - OFF_LINE.lost * clamp((lateral - OFF_LINE.from) / (OFF_LINE.to - OFF_LINE.from), 0, 1);
  }
}
