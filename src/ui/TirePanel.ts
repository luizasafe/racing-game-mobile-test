// Painel de pneus do Campeonato GT3
export class TirePanel {
  readonly element = document.createElement('aside');
  private tires: HTMLElement[] = [];
  private temps = [0.4, 0.4, 0.4, 0.4]; // 0 = frio, 0.5 = ideal, 1 = quente/gasto
  private wear = [1, 1, 1, 1]; // 1 = 100%, 0 = 0%

  constructor() {
    this.element.className = 'tire-panel';
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="tire-car">
        <div class="tire t-fl"></div>
        <div class="tire t-fr"></div>
        <div class="tire t-rl"></div>
        <div class="tire t-rr"></div>
        <div class="car-body"></div>
      </div>
      <div class="tire-labels">
        <span>FL</span><span>FR</span><span>RL</span><span>RR</span>
      </div>`;
    this.tires = Array.from(this.element.querySelectorAll('.tire'));
    document.body.append(this.element);
  }

  show() { this.element.hidden = false; }
  hide() { this.element.hidden = true; }

  reset() {
    this.temps = [0.35, 0.35, 0.35, 0.35];
    this.wear = [1, 1, 1, 1];
    this.update();
  }

  /** temp: 0–1 (0 frio, 0.5 ideal, 1 quente), wear: 0–1 */
  set(index: number, temp: number, wear: number) {
    this.temps[index] = Math.max(0, Math.min(1, temp));
    this.wear[index] = Math.max(0, Math.min(1, wear));
    this.update();
  }

  private update() {
    this.tires.forEach((el, i) => {
      const t = this.temps[i];
      const w = this.wear[i];
      // Cor: azul (frio) → verde (ideal) → vermelho (quente)
      let r = 0, g = 0, b = 0;
      if (t < 0.5) {
        const k = t / 0.5;
        r = Math.round(40 + 40 * k);
        g = Math.round(80 + 140 * k);
        b = Math.round(180 - 100 * k);
      } else {
        const k = (t - 0.5) / 0.5;
        r = Math.round(80 + 160 * k);
        g = Math.round(220 - 140 * k);
        b = Math.round(80 - 60 * k);
      }
      // Intensidade baseada no wear
      const alpha = 0.35 + 0.65 * w;
      el.style.background = `rgba(${r},${g},${b},${alpha})`;
      el.style.boxShadow = `0 0 8px rgba(${r},${g},${b},${alpha * 0.6})`;
    });
  }
}
