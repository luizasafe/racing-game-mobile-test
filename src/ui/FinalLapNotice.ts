import './FinalLapNotice.css';

// Aviso "ÚLTIMA VOLTA" no meio da tela, por alguns segundos, ao entrar na última volta.

const SHOW_SECONDS = 2.5;

export class FinalLapNotice {
  private readonly element = document.createElement('div');
  private left = 0;

  constructor(parent: HTMLElement) {
    this.element.className = 'final-lap';
    this.element.setAttribute('role', 'status');
    this.element.hidden = true;
    this.element.textContent = 'Última volta';
    parent.append(this.element);
  }

  show() {
    this.left = SHOW_SECONDS;
    this.element.hidden = false;
  }

  /** O relógio anda só com o jogo andando. */
  tick(deltaSeconds: number) {
    if (this.element.hidden) return;
    this.left -= deltaSeconds;
    if (this.left <= 0) this.hide();
  }

  hide() {
    this.left = 0;
    this.element.hidden = true;
  }
}
