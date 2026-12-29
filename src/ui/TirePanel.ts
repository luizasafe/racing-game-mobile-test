import './TirePanel.css';
import type { TireState } from '../racing/TireSystem';

export class TirePanel {
  private readonly element = document.createElement('div');
  private readonly bars: HTMLElement[] = [];
  private readonly temps: HTMLElement[] = [];

  constructor(parent: HTMLElement) {
    this.element.className = 'tire-panel';
    this.element.style.display = 'none';
    const labels = ['DE', 'DD', 'TE', 'TD'];
    this.element.innerHTML = labels.map(l =>
      `<div class="tire-bar"><span class="temp">--</span><i></i><span>${l}</span></div>`
    ).join('');
    this.temps.push(...Array.from(this.element.querySelectorAll('.temp')) as HTMLElement[]);
    this.bars.push(...Array.from(this.element.querySelectorAll('i')) as HTMLElement[]);
    parent.append(this.element);
  }

  show() { this.element.style.display = 'flex'; }
  hide() { this.element.style.display = 'none'; }

  update(tires: TireState[]) {
    tires.forEach((t, i) => {
      const bar = this.bars[i];
      const temp = this.temps[i];
      if (!bar || !temp) return;
      bar.style.height = `${Math.max(20, t.wear * 100)}%`;
      bar.className = t.temp < 60 ? 'cold' : t.temp > 105 ? 'hot' : 'ok';
      temp.textContent = `${Math.round(t.temp)}°`;
    });
  }
}
