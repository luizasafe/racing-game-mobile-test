export class TirePanel {
  readonly element = document.createElement('aside');
  private tires: HTMLElement[] = [];
  private temps = [0.3, 0.3, 0.3, 0.3];
  private wear = [1, 1, 1, 1];

  constructor() {
    this.element.className = 'tire-panel';
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="tire-grid">
        <div class="tire-wrap"><div class="tire t0"></div><span class="tire-label">FL</span></div>
        <div class="tire-wrap"><div class="tire t1"></div><span class="tire-label">FR</span></div>
        <div class="tire-wrap"><div class="tire t2"></div><span class="tire-label">RL</span></div>
        <div class="tire-wrap"><div class="tire t3"></div><span class="tire-label">RR</span></div>
      </div>`;
    this.tires = Array.from(this.element.querySelectorAll('.tire'));
    document.body.append(this.element);
  }

  show() { this.element.hidden = false; }
  hide() { this.element.hidden = true; }

  reset() {
    this.temps = [0.28, 0.28, 0.28, 0.28];
    this.wear = [1, 1, 1, 1];
    this.update();
  }

  set(index: number, temp: number, wear: number) {
    this.temps[index] = Math.max(0, Math.min(1, temp));
    this.wear[index] = Math.max(0, Math.min(1, wear));
    this.update();
  }

  private colorFor(temp: number): string {
    // AMS2 style: blue → cyan → green → yellow → orange → red
    if (temp < 0.35) return '#60a5fa';          // frio (azul)
    if (temp < 0.48) return '#22d3ee';          // aquecendo
    if (temp < 0.62) return '#4ade80';          // ideal (verde)
    if (temp < 0.75) return '#facc15';          // quente (amarelo)
    if (temp < 0.88) return '#fb923c';          // muito quente
    return '#f87171';                           // crítico (vermelho)
  }

  private update() {
    this.tires.forEach((el, i) => {
      const t = this.temps[i];
      const w = this.wear[i];
      el.style.setProperty('--color', this.colorFor(t));
      // Altura do preenchimento = wear (100% = cheio)
      el.style.setProperty('--fill', `${Math.round(w * 100)}%`);
    });
  }
}
