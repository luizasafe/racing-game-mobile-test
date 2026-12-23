import type { WebGLRenderer } from 'three';

// Nitidez automática: usa a maior resolução que o aparelho aguenta. Se os quadros
// ficarem lentos, reduz um degrau por vez para segurar o mínimo de 30 FPS.

const LEVELS = [1.25, 1.5, 1.75, 2, 2.25];
const FIRST_LEVEL = 3;
/** Acima disto (cerca de 40 FPS) já é hora de aliviar, antes de chegar perto dos 30. */
const SLOW_MS = 25;
const FAST_MS = 17.5;
const WINDOW_MS = 1500;
/** Janelas boas seguidas antes de tentar mais nitidez. */
const PATIENCE = 6;

export class AdaptiveResolution {
  private level = FIRST_LEVEL;
  private ceiling = LEVELS.length - 1;
  private frames = 0;
  private elapsed = 0;
  private good = 0;
  /** Como estava antes da primeira redução, para conferir se reduzir adiantou. */
  private start: { level: number; average: number } | null = null;
  private settle = 1;
  private capped = false;

  constructor(private readonly renderer: WebGLRenderer) {
    this.apply();
  }

  get pixelRatio() {
    return Math.min(window.devicePixelRatio, LEVELS[this.level]);
  }

  private apply() {
    this.renderer.setPixelRatio(this.pixelRatio);
    this.frames = this.elapsed = this.good = 0;
    // A troca em si custa um quadro lento, que não entra na conta.
    this.settle = 1;
  }

  frame(frameMs: number) {
    // Pausas do sistema não são lentidão do jogo.
    if (frameMs > 250) { this.frames = this.elapsed = 0; return; }
    this.frames++; this.elapsed += frameMs;
    if (this.elapsed < WINDOW_MS) return;
    const average = this.elapsed / this.frames;
    this.frames = this.elapsed = 0;
    if (this.settle > 0) { this.settle--; return; }

    if (average > SLOW_MS) {
      if (this.capped) return;
      this.start ??= { level: this.level, average };
      if (this.level > 0) {
        this.level--; this.ceiling = this.level;
      } else {
        // Nem no mínimo melhorou: o limite não é a resolução (ex.: modo de pouca
        // energia, travado em 30 FPS). Volta a nitidez que tinha.
        if (average < this.start.average * 0.92) return;
        this.level = this.ceiling = this.start.level; this.capped = true;
      }
      this.apply();
    } else {
      this.capped = false; this.start = null;
      this.good = average < FAST_MS ? this.good + 1 : 0;
      if (this.good >= PATIENCE && this.level < this.ceiling && LEVELS[this.level] < window.devicePixelRatio) {
        this.level++; this.apply();
      }
    }
  }
}
