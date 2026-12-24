import type { WebGLRenderer } from 'three';
import { IS_COMPUTER } from './quality';

// Nitidez automática: usa a maior resolução que o aparelho aguenta. Se os quadros
// ficarem lentos, reduz um degrau por vez: no celular, para segurar o mínimo de
// 30 FPS; no computador, para ficar em 60 ou mais.

/** No computador a tela tem menos pontos por centímetro: acima do natural, a imagem é reduzida e fica mais lisa. */
const NATIVE = Math.max(1, window.devicePixelRatio);
const LEVELS = IS_COMPUTER
  ? [0.7, 0.85, 1, 1.25, 1.5].map((scale) => Math.min(scale * NATIVE, 2.5))
  : [1.25, 1.5, 1.75, 2, 2.25];
const FIRST_LEVEL = IS_COMPUTER ? 2 : 3;
/** Maior nitidez que faz sentido nesta tela. */
const FINEST = IS_COMPUTER ? Infinity : window.devicePixelRatio;
/**
 * Acima disto é hora de aliviar. No celular, cerca de 40 FPS, antes de chegar perto
 * dos 30; no computador, logo que os 60 escapam.
 */
const SLOW_MS = IS_COMPUTER ? 18.2 : 25;
const FAST_MS = IS_COMPUTER ? 17.1 : 17.5;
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
  /** Quadro mais rápido já mantido: em telas de 120 Hz ou mais, mostra se ainda há folga. */
  private fastest = Infinity;

  /** `lighten` corta os extras antes de mexer na nitidez; devolve se havia o que cortar. */
  constructor(private readonly renderer: WebGLRenderer, private readonly lighten: () => boolean) {
    this.apply();
  }

  get pixelRatio() {
    return Math.min(FINEST, LEVELS[this.level]);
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

    this.fastest = Math.min(this.fastest, average);
    if (average > SLOW_MS) {
      if (this.capped) return;
      // Acima da nitidez natural, volta a ela primeiro; depois, os extras.
      if ((!IS_COMPUTER || this.level <= FIRST_LEVEL) && this.lighten()) { this.settle = 1; return; }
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
      this.good = average < FAST_MS && average < this.fastest * 1.15 ? this.good + 1 : 0;
      if (this.good >= PATIENCE && this.level < this.ceiling && LEVELS[this.level] < FINEST) {
        this.level++; this.apply();
      }
    }
  }
}
