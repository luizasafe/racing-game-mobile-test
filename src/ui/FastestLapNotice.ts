import './FastestLapNotice.css';
import { formatLapTime } from '../racing/LapTimer';
import type { FastLap } from '../racing/FastestLap';

// A faixa roxa de volta mais rápida, no alto da tela por alguns segundos.

const SHOW_SECONDS = 5;

export class FastestLapNotice {
  private readonly element = document.createElement('div');
  private left = 0;

  constructor(parent: HTMLElement) {
    this.element.className = 'fastest-lap';
    this.element.setAttribute('role', 'status');
    this.element.hidden = true;
    this.element.innerHTML = '<i aria-hidden="true">⏱</i><div><span></span><p><b></b><strong></strong></p></div>';
    parent.append(this.element);
  }

  /** `alone` é sem adversário: a volta é o recorde do jogador. */
  show({ name, ms }: FastLap, alone: boolean) {
    this.element.querySelector('span')!.textContent = alone ? 'Seu novo recorde' : 'Volta mais rápida';
    this.element.querySelector('b')!.textContent = name ?? 'Você';
    this.element.querySelector('strong')!.textContent = formatLapTime(ms).replace(/^0/, '');
    this.left = SHOW_SECONDS;
    // Uma volta melhor no meio do aviso refaz a entrada.
    this.element.hidden = true;
    void this.element.offsetWidth;
    this.element.hidden = false;
  }

  /** O relógio anda só com o jogo andando. */
  tick(deltaSeconds: number) {
    if (this.element.hidden) return;
    this.left -= deltaSeconds;
    if (this.left <= 0) this.hide();
  }

  hide() {
    this.element.hidden = true;
  }
}
