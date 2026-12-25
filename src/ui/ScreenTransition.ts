import './ScreenTransition.css';

// Passagem de uma tela para outra: uma faixa inclinada cobre a tela inteira, a troca
// acontece por baixo dela e a faixa sai pelo outro lado. Só move uma camada pronta,
// então continua lisa mesmo se a tela nova demorar um instante para ser montada.

const COVER_MS = 190, UNCOVER_MS = 270;
/** Se o sistema segurar a animação ou os quadros, a troca não fica esperando. */
const PATIENCE_MS = 600;

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });
const frame = () => new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()); });

export class ScreenTransition {
  private readonly cover = document.createElement('div');
  private readonly band = document.createElement('i');
  private running = false;

  constructor() {
    this.cover.className = 'screen-transition';
    this.cover.hidden = true;
    this.cover.setAttribute('aria-hidden', 'true');
    this.cover.append(this.band);
    document.body.append(this.cover);
  }

  /** Troca de tela com `swap`; `back` faz a faixa vir do outro lado. Durante a passagem, outros pedidos são ignorados. */
  async run(swap: () => void, back = false) {
    if (this.running) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return swap();
    this.running = true;
    this.cover.hidden = false;
    this.cover.classList.toggle('is-back', back);
    const side = back ? -1 : 1;
    try {
      await this.slide(side, 0, COVER_MS, 'cubic-bezier(.5, 0, .8, .6)');
      swap();
      // A faixa só abre com a tela nova já desenhada.
      await Promise.race([frame().then(frame), wait(PATIENCE_MS)]);
      await this.slide(0, -side, UNCOVER_MS, 'cubic-bezier(.2, .6, .3, 1)');
    } finally {
      this.cover.hidden = true;
      this.running = false;
    }
  }

  private async slide(from: number, to: number, duration: number, easing: string) {
    const at = (place: number) => ({ transform: `translate3d(${place * 100}%, 0, 0) skewX(-14deg)` });
    const animation = this.band.animate([at(from), at(to)], { duration, easing, fill: 'forwards' });
    await Promise.race([animation.finished.catch(() => {}), wait(duration + PATIENCE_MS)]);
  }
}
