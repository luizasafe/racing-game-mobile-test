import type { WheelContact } from '../physics/VehicleBody';

// Vibração do controle: derrapagem, zebra, terra e batida. Só lê o carro.
//
// O controle tem dois motores: o pesado fica do lado esquerdo e o leve do lado
// direito. O que acontece de um lado vibra só o motor daquele lado.

/** Segundos entre dois pedidos ao controle; cada um dura um pouco mais, para não falhar. */
const EVERY = 0.05;
const HOLD_MS = 90;
/** Zebra: abaixo de `from` km/h não treme; em `full` treme tudo. */
const KERB = { from: 15, full: 160 };
/** Terra e grama, nas mesmas unidades. */
const DIRT = { from: 8, full: 120 };
/** Derrapagem: a partir de quanto o pneu escorrega (0 a 1) sai fumaça, e o controle treme. */
const SLIDE = 0.3;
/** Batida: de um raspão (`soft`, em m/s) a uma pancada cheia (`hard`). */
const HIT = { soft: 0.35, hard: 6, ms: 220 };

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const pace = (speed: number, { from, full }: { from: number; full: number }) =>
  (speed > from ? 0.4 + 0.6 * clamp((speed - from) / (full - from)) : 0);

export class Rumble {
  private wait = 0;
  /** Segundos em que a batida ainda está tocando e nada a substitui. */
  private hit = 0;
  private beat = false;

  constructor(private readonly play: (strong: number, weak: number, ms: number) => void) {}

  /** `wheels` na ordem da física: esquerda e direita da frente, depois de trás. */
  update(delta: number, speedKmh: number, wheels: readonly WheelContact[] | undefined, impact: { force: number; side: number }) {
    this.wait -= delta;
    this.hit -= delta;
    if (impact.force > 0) {
      const force = clamp((impact.force - HIT.soft) / (HIT.hard - HIT.soft));
      this.hit = HIT.ms / 1000;
      this.play(impact.side > 0 ? 0 : 0.35 + 0.65 * force, impact.side < 0 ? 0 : 0.3 + 0.7 * force, HIT.ms);
      return;
    }
    if (this.hit > 0 || this.wait > 0 || !wheels) return;
    const speed = Math.abs(speedKmh);
    // Alterna forte e fraco: a zebra é feita de gomos e o pneu arrastando trepida.
    const beat = !this.beat;
    const kerb = pace(speed, KERB), dirt = pace(speed, DIRT);
    /** Força de cada lado: esquerda, direita. */
    const sides = [0, 0];
    wheels.forEach((wheel, i) => {
      if (!wheel.grounded) return;
      const slide = wheel.slide > SLIDE ? 0.35 + 0.65 * clamp((wheel.slide - SLIDE) / (1 - SLIDE)) : 0;
      const ground = wheel.surface === 'kerb' ? kerb * (beat ? 1 : 0.25)
        : wheel.surface === 'grass' ? dirt * (beat ? 0.7 : 0.5) : 0;
      sides[i % 2] = Math.max(sides[i % 2]!, slide * (beat ? 1 : 0.6), ground);
    });
    const [left, right] = sides as [number, number];
    if (!left && !right) return;
    this.wait = EVERY;
    this.beat = beat;
    this.play(left * 0.55, right * 0.9, HOLD_MS);
  }
}
