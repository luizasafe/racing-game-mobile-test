import './TyrePanel.css';
import type { TyreSystem } from '../racing/TyreSystem';

// Os quatro pneus do campeonato, vistos de cima, com a frente do carro para cima. Em cada
// um: a temperatura, a barra da vida que resta e, do lado de dentro, a luz do freio.

const WHEELS = ['Dianteiro esquerdo', 'Dianteiro direito', 'Traseiro esquerdo', 'Traseiro direito'];

/** Azul, verde, amarelo e vermelho: a cor passa de uma para a outra conforme a temperatura. */
const COLOURS = [[74, 163, 255], [61, 220, 132], [255, 214, 10], [255, 69, 58]];

function colourFor(heat: number) {
  const from = Math.min(COLOURS.length - 2, Math.floor(heat)), share = heat - from;
  return `rgb(${COLOURS[from].map((value, i) => Math.round(value + (COLOURS[from + 1][i] - value) * share)).join(', ')})`;
}

export class TyrePanel {
  private readonly element = document.createElement('div');
  private readonly wheels: { temp: HTMLElement; life: HTMLElement; root: HTMLElement; shown: string }[];
  private wait = 0;

  constructor(scene: HTMLElement) {
    this.element.className = 'tyre-panel';
    this.element.hidden = true;
    this.wheels = WHEELS.map((name) => {
      const root = document.createElement('div');
      root.setAttribute('aria-label', name);
      root.innerHTML = '<b>65°</b><i class="tyre"><i></i></i><i class="disc"></i>';
      this.element.append(root);
      return { root, temp: root.querySelector('b')!, life: root.querySelector<HTMLElement>('.tyre i')!, shown: '' };
    });
    scene.append(this.element);
  }

  setVisible(visible: boolean) {
    if (this.element.hidden !== visible) return;
    this.element.hidden = !visible;
    this.wait = 0;
  }

  /** Redesenha cinco vezes por segundo, e só a roda que mudou. */
  update(delta: number, system: TyreSystem) {
    this.wait -= delta;
    if (this.wait > 0) return;
    this.wait = 0.2;
    this.wheels.forEach((wheel, i) => {
      const tyre = system.tyres[i], temp = Math.round(tyre.temp), life = Math.round(tyre.life * 100);
      const colour = colourFor(system.heatOf(tyre)), brake = system.brakeHeatOf(system.brakes[i]);
      const shown = `${temp} ${life} ${colour} ${brake}`;
      if (shown === wheel.shown) return;
      wheel.shown = shown;
      wheel.temp.textContent = `${temp}°`;
      wheel.life.style.height = `${life}%`;
      wheel.life.style.backgroundColor = colour;
      wheel.root.dataset.brake = brake;
      wheel.root.classList.toggle('is-worn', life < 30);
    });
  }
}
