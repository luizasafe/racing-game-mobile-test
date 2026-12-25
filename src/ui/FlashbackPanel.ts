import './FlashbackPanel.css';
import { FLASHBACKS, type Flashback } from '../racing/Flashback';

// O botão do flashback na pista e a barra para escolher até onde voltar.

export class FlashbackPanel {
  private readonly button = document.createElement('button');
  private readonly left: HTMLElement;
  private readonly panel = document.createElement('div');
  private readonly title: HTMLElement;
  private readonly time: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly counter = document.createElement('div');

  constructor(private readonly parent: HTMLElement, private readonly flashback: Flashback) {
    this.button.type = 'button';
    this.button.className = 'flashback-button';
    this.button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 6 4 12l7 6zM20 6l-7 6 7 6z" fill="currentColor"/></svg><b></b>`;
    this.left = this.button.querySelector('b')!;
    // No toque, e não no clique: com o outro dedo na direção, o iPhone não manda o clique.
    this.button.addEventListener('pointerdown', () => flashback.open());

    this.panel.className = 'flashback-panel';
    this.panel.innerHTML = `<div class="flashback-box">
      <button type="button">CANCELAR</button>
      <div class="flashback-choice">
        <div class="flashback-heading"><strong></strong><output></output></div>
        <div class="flashback-bar"><i></i></div>
      </div>
      <button type="button" class="main">RETOMAR DAQUI</button>
      <p>No controle: ◀ ▶ escolhe, A/✕ retoma, B/○ cancela.</p>
    </div>`;
    this.title = this.panel.querySelector('strong')!;
    this.time = this.panel.querySelector('output')!;
    this.bar = this.panel.querySelector('.flashback-bar')!;
    const [cancel, confirm] = this.panel.querySelectorAll('button');
    cancel.addEventListener('click', () => flashback.cancel());
    confirm.addEventListener('click', () => flashback.confirm());
    const seek = (event: PointerEvent) => {
      const { left, width } = this.bar.getBoundingClientRect();
      flashback.seek(Math.min(1, Math.max(0, (event.clientX - left) / width)));
    };
    this.bar.addEventListener('pointerdown', (event) => { this.bar.setPointerCapture(event.pointerId); seek(event); });
    this.bar.addEventListener('pointermove', (event) => { if (this.bar.hasPointerCapture(event.pointerId)) seek(event); });

    this.counter.className = 'flashback-counter';
    this.counter.setAttribute('role', 'status');
    this.counter.hidden = this.panel.hidden = this.button.hidden = true;
    parent.append(this.button, this.panel, this.counter);
  }

  count(seconds: number) {
    this.counter.textContent = String(seconds);
  }

  /** `allowed`: este modo tem flashback e o jogador está pilotando. */
  update(allowed: boolean) {
    const { flashback } = this;
    this.parent.classList.toggle('is-flashback', flashback.active);
    this.panel.hidden = !flashback.choosing;
    this.counter.hidden = !flashback.active || flashback.choosing;
    this.button.hidden = !allowed || flashback.active;
    if (!this.button.hidden) {
      this.button.disabled = !flashback.ready;
      write(this.left, String(flashback.left));
      const label = `Flashback: restam ${flashback.left} de ${FLASHBACKS}`;
      if (this.button.ariaLabel !== label) this.button.ariaLabel = label;
    }
    if (!flashback.choosing) return;
    write(this.title, `FLASHBACK · RESTAM ${flashback.left} DE ${FLASHBACKS}`);
    write(this.time, `−${flashback.secondsBack.toFixed(1).replace('.', ',')} s`);
    this.bar.style.setProperty('--share', String(flashback.share));
  }
}

function write(element: HTMLElement, text: string) {
  if (element.textContent !== text) element.textContent = text;
}
