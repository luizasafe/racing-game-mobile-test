import './ProximityRadar.css';
import type { Nearby } from '../racing/proximity';

// Radar de carros próximos, como o do Automobilista 2: visto de cima, o seu carro no
// meio e a silhueta dos outros onde eles estão. Branco chegando, amarelo perto,
// vermelho quase encostando.

const CARS = 6;
/** Pixels por metro: um carro (4,5 × 2 m) fica com 27 × 12. */
const SCALE = 6;
/** Silhueta vista de cima, com o bico para cima, centrada em (0, 0). */
const BODY = 'M-3.5-13.5Q0-14.6 3.5-13.5Q5.6-12.6 5.8-9L6-4L5.4-1L6 5L6 11Q5.8 13 4 13.2H-4Q-5.8 13-6 11V5L-5.4-1L-6-4L-5.8-9Q-5.6-12.6-3.5-13.5Z';
const DETAILS = '<path class="glass" d="M-3.8-4Q0-6 3.8-4L3 0H-3ZM-3 6H3L3.4 8.5H-3.4Z"/><path class="wing" d="M-7 11.4H7V14H-7Z"/>';
const car = (name: string) => `<g class="${name}"><path d="${BODY}"/>${DETAILS}</g>`;

export class ProximityRadar {
  private readonly element = document.createElement('div');
  private readonly others: SVGGElement[];
  private on = true;

  constructor(parent: HTMLElement) {
    this.element.className = 'proximity-radar';
    this.element.hidden = true;
    // O carro de exemplo só aparece no Editar layout.
    this.element.innerHTML = `<svg viewBox="-47 -66 94 132" aria-hidden="true">
      <g transform="translate(-19 22)">${car('sample close')}</g>${car('other').repeat(CARS)}${car('me')}</svg>`;
    this.others = [...this.element.querySelectorAll<SVGGElement>('.other')];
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
