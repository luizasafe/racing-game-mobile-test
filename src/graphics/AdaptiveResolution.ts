import type { WebGLRenderer } from 'three';
import { IS_COMPUTER } from './quality';

// Nitidez automática: usa a maior resolução que o aparelho aguenta. Se os quadros
// ficarem lentos, reduz: no celular, um degrau por vez, para segurar o mínimo de
// 30 FPS; no computador, até a placa de vídeo dar conta de 144 quadros por segundo.

/** O computador começa na nitidez natural da tela, até 2x, e só reduz se faltar fôlego. */
const LEVELS = IS_COMPUTER
  ? [0.55, 0.65, 0.75, 0.85, 1].map((scale) => scale * Math.min(Math.max(1, window.devicePixelRatio), 2))
  : [1.25, 1.5, 1.75, 2, 2.25];
const FIRST_LEVEL = IS_COMPUTER ? 4 : 3;
/** Maior nitidez que faz sentido nesta tela. */
const FINEST = IS_COMPUTER ? Infinity : window.devicePixelRatio;
/**
 * Acima disto é hora de aliviar. No celular, cerca de 40 FPS, antes de chegar perto
 * dos 30; no computador que não mede a placa de vídeo, logo que os 60 escapam.
 */
const SLOW_MS = IS_COMPUTER ? 18.2 : 25;
const FAST_MS = IS_COMPUTER ? 17.1 : 17.5;
const WINDOW_MS = 1500;
/** Janelas boas seguidas antes de tentar mais nitidez. */
const PATIENCE = 6;

/** No computador: o ritmo buscado, de uma tela de 144 Hz, e a folga para medi-lo. */
const TARGET_MS = 1000 / 144, ON_TARGET_MS = TARGET_MS * 1.06;
/** Tempo da placa por quadro que costuma caber nesse ritmo. */
const COMFORT_MS = TARGET_MS * 0.85;
/** Fração do quadro ocupada pela placa: acima da primeira, é ela que segura; abaixo da segunda, sobra. */
const LIMITING = 0.75, SPARE = 0.65;

/** Tempo da placa de vídeo por quadro, em ms, ou null enquanto não há medida. */
export interface GraphicsClock { readonly graphicsMs: number | null; forget(): void }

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
  /** No computador: janelas com folga antes de subir. Dobra quando subir não deu certo. */
  private patience = PATIENCE;
  private raised = false;
  /** Para o relatório da volta: cada mudança e quando aconteceu. */
  private readonly opened = performance.now();
  private readonly changes: string[] = [];

  /** `lighten` corta os extras antes de mexer na nitidez; devolve se havia o que cortar. */
  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly clock: GraphicsClock,
    private readonly lighten: () => boolean,
  ) {
    this.apply();
  }

  get pixelRatio() {
    return Math.min(FINEST, LEVELS[this.level]);
  }

  /** Ex.: "2.00 ao abrir → 1.75 aos 8 s". */
  history() {
    return this.changes.join(' → ');
  }

  private note(what: string) {
    const seconds = Math.round((performance.now() - this.opened) / 1000);
    this.changes.push(`${what} ${this.changes.length ? `aos ${seconds} s` : 'ao abrir'}`);
    // Guarda o começo e as mais recentes.
    if (this.changes.length > 12) this.changes.splice(1, 1);
  }

  private apply() {
    this.renderer.setPixelRatio(this.pixelRatio);
    this.note(this.pixelRatio.toFixed(2));
    this.frames = this.elapsed = this.good = 0;
    this.clock.forget();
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

    const { graphicsMs } = this.clock;
    if (IS_COMPUTER && graphicsMs !== null) this.followScreen(average, graphicsMs);
    else this.holdMinimum(average);
  }

  /**
   * Computador: só reduz quando a placa de vídeo é o que segura o ritmo. Numa tela de
   * 60 Hz os quadros também demoram, mas com a placa folgada, e a nitidez fica.
   */
  private followScreen(average: number, graphicsMs: number) {
    if (average > ON_TARGET_MS && graphicsMs > average * LIMITING) {
      this.good = 0;
      if (this.capped) return;
      if (this.level === 0) {
        if (this.lighten()) { this.note('retrovisores mais leves'); this.settle = 1; this.clock.forget(); return; }
        // Reduzir quase não adiantou: o peso não está nos pixels. Volta a nitidez.
        if (this.start && graphicsMs > this.start.average * 0.92) {
          this.level = this.start.level; this.capped = true; this.apply();
        }
        return;
      }
      this.start ??= { level: this.level, average: graphicsMs };
      if (this.raised) { this.patience *= 2; this.raised = false; }
      // Vai direto ao degrau que deve bastar, em vez de passar por todos.
      const wanted = LEVELS[this.level] * Math.sqrt(COMFORT_MS / graphicsMs);
      do this.level--; while (this.level > 0 && LEVELS[this.level] > wanted);
      this.apply();
      return;
    }
    this.capped = false; this.start = null;
    const next = LEVELS[this.level + 1];
    const fits = next !== undefined && graphicsMs * (next / LEVELS[this.level]) ** 2 < average * SPARE;
    this.good = fits ? this.good + 1 : 0;
    if (this.good >= this.patience) { this.level++; this.raised = true; this.apply(); }
  }

  private holdMinimum(average: number) {
    if (average > SLOW_MS) {
      if (this.capped) return;
      if (this.lighten()) { this.note('retrovisores mais leves'); this.settle = 1; return; }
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
      if (this.good >= PATIENCE && this.level < this.ceiling && LEVELS[this.level] < FINEST) {
        this.level++; this.apply();
      }
    }
  }
}
