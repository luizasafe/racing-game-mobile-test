import './ProximityRadar.css';
import type { Nearby } from '../racing/proximity';

// Aviso de carro próximo, como o do Gran Turismo: um arco em volta do seu carro,
// do lado em que o outro está. Branco chegando, amarelo perto, vermelho quase encostando.

const MARKS = 4;
/** Elipse em que os arcos andam, achatada como o chão visto de trás. */
const RX = 150, RY = 88;
/** Metade da abertura de cada arco, em radianos. */
const HALF = 0.3;

function arc(angle: number) {
  const point = (a: number) => `${(RX * Math.sin(a)).toFixed(1)} ${(-RY * Math.cos(a)).toFixed(1)}`;
  return `M${point(angle - HALF)}A${RX} ${RY} 0 0 1 ${point(angle + HALF)}`;
}

export class ProximityRadar {
  private readonly element = document.createElement('div');
  private readonly marks: SVGPathElement[];
  private on = true;

  constructor(parent: HTMLElement) {
    this.element.className = 'proximity-radar';
    this.element.hidden = true;
    // O arco de exemplo só aparece no Editar layout.
    this.element.innerHTML = `<svg viewBox="-170 -106 340 212" aria-hidden="true">
      <path class="sample" d="${arc(Math.PI * 0.75)}"/>${'<path d=""/>'.repeat(MARKS)}</svg>`;
    this.marks = [...this.element.querySelectorAll<SVGPathElement>('path:not(.sample)')];
    parent.append(this.element);
  }

  setOn(on: boolean) {
    this.on = on;
    if (!on) this.hide();
  }

  update(cars: readonly Nearby[]) {
    if (!this.on || !cars.length) return this.hide();
    const shown = cars.slice(-MARKS);
    this.marks.forEach((mark, i) => {
      const car = shown[i];
      mark.style.display = car ? '' : 'none';
      if (!car) return;
      mark.setAttribute('d', arc(car.angle));
      mark.setAttribute('class', car.level);
      // Surge de leve no limite do alcance e engrossa conforme chega.
      mark.style.opacity = String(Math.min(1, 0.2 + car.closeness * 1.6).toFixed(2));
      mark.style.strokeWidth = (5 + car.closeness * 9).toFixed(1);
    });
    this.element.hidden = false;
  }

  hide() {
    if (!this.element.hidden) this.element.hidden = true;
  }
}
