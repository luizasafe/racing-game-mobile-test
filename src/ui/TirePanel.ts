import './TirePanel.css';
import type { TireState, BrakeState } from '../racing/TireSystem';

export class TirePanel {
  private readonly element = document.createElement('div');
  private readonly tireBars: HTMLElement[] = [];
  private readonly tireTemps: HTMLElement[] = [];
  private readonly brakeBars: HTMLElement[] = [];

  constructor(parent: HTMLElement) {
    this.element.className = 'tire-panel';
    this.element.style.display = 'none';
    const labels = ['DE', 'DD', 'TE', 'TD'];
    this.element.innerHTML = `
      <div class="tire-row">${labels.map(l => `<div class="tire-bar"><span class="temp">--</span><i class="tire"></i><span>${l}</span></div>`).join('')}</div>
      <div class="brake-row">${labels.map(() => `<div class="brake-bar"><i class="brake"></i></div>`).join('')}</div>
    `;
    this.tireTemps.push(...Array.from(this.element.querySelectorAll('.temp')) as HTMLElement[]);
    this.tireBars.push(...Array.from(this.element.querySelectorAll('.tire')) as HTMLElement[]);
    this.brakeBars.push(...Array.from(this.element.querySelectorAll('.brake')) as HTMLElement[]);
    parent.append(this.element);
  }

  show() { this.element.style.display = 'flex'; }
  hide() { this.element.style.display = 'none'; }

  update(tires: TireState[], brakes: BrakeState[]) {
    tires.forEach((t, i) => {
      const bar = this.tireBars[i];
      const temp = this.tireTemps[i];
      if (!bar || !temp) return;
      bar.style.height = `${Math.max(20, t.wear * 100)}%`;
      bar.className = 'tire ' + (t.temp < 60 ? 'cold' : t.temp > 105 ? 'hot' : 'ok');
      temp.textContent = `${Math.round(t.temp)}°`;
    });
    brakes.forEach((b, i) => {
      const bar = this.brakeBars[i];
      if (!bar) return;
      const pct = Math.min(1, (b.temp - 40) / 500);
      bar.style.height = `${Math.max(15, pct * 100)}%`;
      bar.className = 'brake ' + (b.temp < 200 ? 'cool' : b.temp > 500 ? 'hot' : 'warm');
    });
  }
}
