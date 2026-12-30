// A fila de modos do menu inicial: todos ficam à vista, com o marcado grande e os outros
// menores. Anda com o dedo, a roda do mouse, as setas do teclado ou um toque na palavra.

export interface Mode { id: string; label: string; button: string; act(): void }

/** Arrasto, em pixels, que passa um modo; e quanto o dedo pode tremer em um toque. */
const DRAG = 170, TAP = 8;
/** Velocidade, em pixels por milissegundo, que passa ao próximo modo mesmo num arrasto curto. */
const FLICK = 0.35;
const SMALL = 0.4, GAP = 26;

export class ModeRow {
  readonly element = document.createElement('div');
  /** Modo marcado. */
  index = 0;
  private shown = 0;
  private drag: { id: number; x: number; from: number; lastX: number; lastAt: number; speed: number; moved: boolean; word: number } | null = null;
  private readonly words: HTMLElement[];
  private widths: number[] = [];
  /** Encolhe a fila inteira onde ela não cabe. */
  private fit = 1;
  private frame = 0;
  private wheelAt = 0;
  /** Tamanho dos modos não marcados em relação ao marcado. */
  small = SMALL;

  constructor(private readonly surface: HTMLElement, private readonly modes: readonly Mode[], private readonly onChange: () => void) {
    this.element.className = 'mode-row';
    this.element.setAttribute('role', 'tablist');
    this.element.setAttribute('aria-label', 'Modo de jogo');
    this.words = modes.map(({ label }) => {
      const word = document.createElement('div');
      word.className = 'mode-word';
      word.setAttribute('role', 'tab');
      word.textContent = label;
      this.element.append(word);
      return word;
    });
    surface.addEventListener('pointerdown', (event) => this.press(event));
    surface.addEventListener('pointermove', (event) => this.pull(event));
    surface.addEventListener('pointerup', (event) => this.release(event));
    surface.addEventListener('pointercancel', () => { this.drag = null; this.animate(); });
    surface.addEventListener('wheel', (event) => {
      const amount = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (Math.abs(amount) < 8 || event.timeStamp - this.wheelAt < 260) return;
      this.wheelAt = event.timeStamp;
      this.step(Math.sign(amount));
    }, { passive: true });
    // A largura das palavras só vale com a fonte certa já carregada.
    void document.fonts?.load('italic 800 40px "Barlow Condensed"').then(() => this.measure());
    addEventListener('resize', () => this.measure());
  }

  get mode() { return this.modes[this.index]; }
  /** Posição na fila, quebrada no meio do caminho: a luz da garagem segue junto. */
  get position() { return this.shown; }

  step(by: number) { this.select(this.index + by); }

  select(index: number) {
    const next = Math.max(0, Math.min(this.modes.length - 1, index));
    if (next !== this.index) { this.index = next; this.onChange(); }
    this.animate();
  }

  /** Marca um modo pelo nome, sem animação. */
  jump(id: string) {
    const index = this.modes.findIndex((mode) => mode.id === id);
    if (index < 0 || index === this.index) return;
    this.index = this.shown = index;
    this.onChange();
    this.draw();
  }

  /** Chame quando o menu volta à tela: escondido, ele não tem medidas. */
  measure() {
    if (!this.element.offsetParent) return;
    this.widths = this.words.map((word) => word.offsetWidth);
    // O nome mais comprido, quando é o marcado, ainda deixa os outros na tela.
    const all = this.widths.reduce((sum, width) => sum + width * this.small + GAP, -GAP);
    this.fit = Math.min(1, this.element.clientWidth / (all + Math.max(...this.widths) * (1 - this.small)));
    this.draw();
  }

  private press(event: PointerEvent) {
    const target = event.target as Element;
    if (this.drag || target.closest('button, .trial-history')) return;
    this.drag = {
      id: event.pointerId, x: event.clientX, from: this.shown, lastX: event.clientX, lastAt: event.timeStamp, speed: 0, moved: false,
      word: this.words.indexOf(target.closest('.mode-word') as HTMLElement),
    };
    this.surface.setPointerCapture(event.pointerId);
  }

  private pull(event: PointerEvent) {
    const { drag } = this;
    if (!drag || event.pointerId !== drag.id) return;
    const moved = event.clientX - drag.x;
    if (Math.abs(moved) > TAP) drag.moved = true;
    if (!drag.moved) return;
    const took = event.timeStamp - drag.lastAt;
    if (took > 0) drag.speed = drag.speed * 0.5 + (event.clientX - drag.lastX) / took * 0.5;
    drag.lastX = event.clientX; drag.lastAt = event.timeStamp;
    const wanted = drag.from - moved / DRAG, last = this.modes.length - 1;
    // Passando da ponta, a fila resiste, mas não trava.
    this.shown = wanted < 0 ? wanted * 0.25 : wanted > last ? last + (wanted - last) * 0.25 : wanted;
    this.draw();
  }

  private release(event: PointerEvent) {
    const { drag } = this;
    if (!drag || event.pointerId !== drag.id) return;
    this.drag = null;
    if (!drag.moved) {
      if (drag.word >= 0 && drag.word !== this.index) this.select(drag.word);
      else if (drag.word >= 0) this.mode.act();
      return;
    }
    const flick = event.timeStamp - drag.lastAt < 90 && Math.abs(drag.speed) > FLICK ? -Math.sign(drag.speed) : 0;
    this.select(flick ? (flick > 0 ? Math.floor(this.shown) + 1 : Math.ceil(this.shown) - 1) : Math.round(this.shown));
  }

  private animate() {
    cancelAnimationFrame(this.frame);
    let last = performance.now();
    const tick = (now: number) => {
      if (this.drag?.moved) return;
      this.shown = this.index + (this.shown - this.index) * Math.exp(-(now - last) / 95);
      last = now;
      if (Math.abs(this.shown - this.index) < 0.002) this.shown = this.index;
      this.draw();
      if (this.shown !== this.index) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** Todos os modos ficam na tela, na mesma ordem; só o tamanho e o brilho seguem o marcado. */
  private draw() {
    const { shown, widths, fit } = this;
    if (!widths.length) return;
    let x = 0;
    this.words.forEach((word, i) => {
      const near = Math.max(0, 1 - Math.abs(i - shown)), size = (this.small + (1 - this.small) * near) * fit;
      word.setAttribute('aria-selected', String(i === this.index));
      word.style.transform = `translateX(${x}px) scale(${size})`;
      word.style.opacity = String(0.6 + 0.4 * near);
      x += widths[i] * size + GAP * fit;
    });
  }
}
