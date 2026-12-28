import './SpeedTrapPanel.css';
import type { TrapReading } from '../racing/speedTrap';

// O aviso do radar, no alto da tela, por alguns segundos depois da passagem.

const SHOW_SECONDS = 4;

export class SpeedTrapPanel {
  private readonly element = document.createElement('div');
  private readonly speed: HTMLElement;
  private readonly note: HTMLElement;
  private left = 0;

  constructor(parent: HTMLElement) {
    this.element.className = 'speed-trap';
    this.element.hidden = true;
    this.element.innerHTML = '<span>RADAR</span><p><strong>000</strong> km/h</p><em>Recorde 000 km/h</em>';
    this.speed = this.element.querySelector('strong')!;
    this.note = this.element.querySelector('em')!;
    parent.append(this.element);
  }

  show({ speed, record, beaten }: TrapReading) {
    this.speed.textContent = String(speed);
    this.note.textContent = beaten ? 'NOVO RECORDE' : record === null ? 'Sem recorde' : `Recorde ${record} km/h`;
    this.element.classList.toggle('is-record', beaten);
    this.element.hidden = false;
    this.left = SHOW_SECONDS;
  }

  /** O tempo na tela só anda com o jogo andando. */
  tick(delta: number) {
    if (this.left > 0 && (this.left -= delta) <= 0) this.hide();
  }

  hide() {
    this.left = 0;
    if (!this.element.hidden) this.element.hidden = true;
  }
}
