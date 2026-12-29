import './ProximityRadar.css';
import type { Nearby } from '../racing/proximity';

// Radar de carros próximos, como o do Automobilista 2: barrinhas soltas vistas de cima,
// a sua (cinza) no meio e as dos outros onde eles estão. Branca chegando, laranja perto,
// vermelha quase encostando.

const CARS = 6;
/** Pixels por metro: um carro (4,5 × 2 m) vira uma barrinha de 25 × 11. */
const SCALE = 5.5;
const car = (name: string) => `<rect class="${name}" x="-5.5" y="-12.5" width="11" height="25" rx="3"/>`;

export class ProximityRadar {
  private readonly element = document.createElement('div');
  private readonly others: SVGRectElement[];
  private on = true;

  constructor(parent: HTMLElement) {
    this.element.className = 'proximity-radar';
    this.element.hidden = true;
    // O carro de exemplo só aparece no Editar layout.
    this.element.innerHTML = `<svg viewBox="-54 -75 108 150" aria-hidden="true">
      <g transform="translate(16 -8)">${car('sample close')}</g>${car('other').repeat(CARS)}${car('me')}</svg>`;
    this.others = [...this.element.querySelectorAll<SVGRectElement>('.other')];
    parent.append(this.element);
  }

  setOn(on: boolean) {
    this.on = on;
    if (!on) this.hide();
  }

  update(cars: readonly Nearby[]) {
    if (!this.on || !cars.length) return this.hide();
    const shown = cars.slice(-CARS);
    this.others.forEach((shape, i) => {
      const other = shown[i];
      shape.style.display = other ? '' : 'none';
      if (!other) return;
      shape.setAttribute('class', `other ${other.level}`);
      shape.setAttribute('transform', `translate(${(other.right * SCALE).toFixed(1)} ${(-other.ahead * SCALE).toFixed(1)}) rotate(${(other.turn * 180 / Math.PI).toFixed(1)})`);
      // Surge de leve no limite do alcance.
      shape.style.opacity = Math.min(1, 0.3 + other.closeness * 1.6).toFixed(2);
    });
    this.element.hidden = false;
  }

  hide() {
    if (!this.element.hidden) this.element.hidden = true;
  }
}
