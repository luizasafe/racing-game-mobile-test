import './TirePanel.css';
import type { TireState } from '../racing/TireSystem';

export class TirePanel {
  private readonly element = document.createElement('div');
  private readonly bars: HTMLElement[] = [];

  constructor(parent: HTMLElement) {
    this.element.className = 'tire-panel';
    this.element.hidden = true;
    const labels = ['DE', 'DD', 'TE', 'TD'];
    this.element.innerHTML = labels.map(l => `<div class="tire-bar"><span>${l}</span><i></i></div>`).join('');
    this.bars.push(...this.element.querySelectorAll('i'));
    parent.append(this.element);
  }

  show() { this.element.hidden = false; }
  hide() { this.element.hidden = true; }

  update(tires: TireState[]) {
    tires.forEach((t, i) => {
      const bar = this.bars[i];
      if (!bar) return;
      bar.style.height = `${t.wear * 100}%`;
      bar.className = t.temp < 65 ? 'cold' : t.temp > 100 ? 'hot' : 'ok';
    });
  }
}
