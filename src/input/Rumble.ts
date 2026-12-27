import type { WheelContact } from '../physics/VehicleBody';

// Vibração do controle: zebra, batida e roda travando. Só lê o carro.

/** Segundos entre dois pedidos ao controle; cada um dura um pouco mais, para não falhar. */
const EVERY = 0.05;
const HOLD_MS = 90;
/** Zebra: abaixo de `from` km/h não treme; em `full` treme tudo. */
const KERB = { from: 15, full: 160 };
/** Batida: de um raspão (`soft`, em m/s) a uma pancada cheia (`hard`). */
const HIT = { soft: 0.35, hard: 6, ms: 220 };

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export class Rumble {
  private wait = 0;
  /** Segundos em que a batida ainda está tocando e nada a substitui. */
  private hit = 0;
  private beat = false;

  constructor(private readonly play: (strong: number, weak: number, ms: number) => void) {}

  update(delta: number, speedKmh: number, wheels: readonly WheelContact[] | undefined, impact: number) {
    this.wait -= delta;
    this.hit -= delta;
    if (impact > 0) {
      const force = clamp((impact - HIT.soft) / (HIT.hard - HIT.soft));
      this.hit = HIT.ms / 1000;
      this.play(0.35 + 0.65 * force, 0.3 + 0.7 * force, HIT.ms);
      return;
    }
    if (this.hit > 0 || this.wait > 0 || !wheels) return;
    const speed = Math.abs(speedKmh);
    let kerbs = 0, lock = 0;
    for (const wheel of wheels) {
      if (!wheel.grounded) continue;
      if (wheel.surface === 'kerb' && speed > KERB.from) kerbs++;
      lock = Math.max(lock, wheel.lock ?? 0);
    }
    if (!kerbs && lock < 0.05) return;
    this.wait = EVERY;
    // Alterna forte e fraco: a zebra é feita de gomos e o ABS pulsa.
    this.beat = !this.beat;
    const pace = 0.4 + 0.6 * clamp((speed - KERB.from) / (KERB.full - KERB.from));
    const kerb = kerbs ? pace * (kerbs > 1 ? 1 : 0.7) : 0;
    this.play(
      Math.max(kerb * (this.beat ? 0.45 : 0.1), lock * (this.beat ? 0.15 : 0)),
      Math.max(kerb * (this.beat ? 0.8 : 0.35), lock * (this.beat ? 0.9 : 0.25)),
      HOLD_MS,
    );
  }
}
