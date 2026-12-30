import './GarageScreen.css';
import { CATEGORIES, type CareerCar } from '../career/careerData';
import type { CarId } from '../physics/carSpecs';

// Escolha do carro da corrida rápida, por cima da garagem do lobby.

/** O GT3 primeiro: é o carro de sempre da corrida rápida. */
export const GARAGE_CARS: readonly CareerCar[] = [...CATEGORIES].reverse().flatMap(({ cars }) => cars);
export const GARAGE_IDS: readonly CarId[] = GARAGE_CARS.map(({ id }) => id);

const STORAGE_KEY = 'racing-lab-race-car';
const TAP = 8, SWIPE = 45;
const arrow = (path: string) => `<svg viewBox="0 0 15 23" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2.8"/></svg>`;
const LEFT = 'M12.500 2L3 11.500l9.500 9.500', RIGHT = 'M2.500 2L12 11.500 2.500 21';

export class GarageScreen {
  readonly element = document.createElement('div');
  /** Carro da corrida rápida, guardado no aparelho. */
  chosen: CarId = 'gt3';
  /** Carro à mostra enquanto a tela está aberta. */
  looking: CarId = 'gt3';
  private from: number | null = null;

  constructor(private readonly parent: HTMLElement, colours: HTMLElement, private readonly leave: () => void) {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as CarId;
      if (GARAGE_IDS.includes(saved)) this.chosen = saved;
    } catch { /* armazenamento bloqueado: começa no GT3 */ }
    const { element } = this;
    element.className = 'garage-screen';
    element.hidden = true;
    element.setAttribute('role', 'dialog');
    element.setAttribute('aria-label', 'Escolher carro');
    element.innerHTML = `<button type="button" class="garage-back" aria-label="Voltar">${arrow(LEFT)}</button>
      <button type="button" class="garage-step is-left" aria-label="Carro anterior">${arrow(LEFT)}</button>
      <button type="button" class="garage-step is-right" aria-label="Próximo carro">${arrow(RIGHT)}</button>
      <div class="garage-car"><small></small><strong></strong><p></p><div class="garage-colours"></div></div>
      <button type="button" class="lobby-go">USAR</button>`;
    element.querySelector('.garage-colours')!.append(colours);
    element.querySelector('.garage-back')!.addEventListener('click', () => this.leave());
    element.querySelector('.is-left')!.addEventListener('click', () => this.step(-1));
    element.querySelector('.is-right')!.addEventListener('click', () => this.step(1));
    element.querySelector('.lobby-go')!.addEventListener('click', () => this.use());
    element.addEventListener('pointerdown', (event) => { this.from = (event.target as Element).closest('button') ? null : event.clientX; });
    element.addEventListener('pointerup', (event) => {
      if (this.from === null) return;
      const moved = event.clientX - this.from, middle = element.clientWidth / 2;
      this.from = null;
      if (Math.abs(moved) > SWIPE) this.step(-Math.sign(moved));
      // Um toque no carro do lado traz ele para o centro.
      else if (Math.abs(moved) < TAP && Math.abs(event.clientX - middle) > middle * 0.45) this.step(Math.sign(event.clientX - middle));
    });
    element.addEventListener('pointercancel', () => { this.from = null; });
    parent.append(element);
  }

  get isOpen() { return !this.element.hidden; }

  open() {
    this.looking = this.chosen;
    this.element.hidden = false;
    this.parent.classList.add('is-garage');
    this.show();
  }

  close() {
    if (!this.isOpen) return;
    this.element.hidden = true;
    this.parent.classList.remove('is-garage');
  }

  use() {
    this.chosen = this.looking;
    try { localStorage.setItem(STORAGE_KEY, this.chosen); } catch { /* vale só nesta visita */ }
    this.leave();
  }

  step(by: number) {
    const next = GARAGE_IDS[GARAGE_IDS.indexOf(this.looking) + by];
    if (!next) return;
    this.looking = next;
    this.show();
  }

  private show() {
    const index = GARAGE_IDS.indexOf(this.looking), { name, about, style } = GARAGE_CARS[index];
    this.element.querySelector('small')!.textContent = about;
    this.element.querySelector('p')!.textContent = style;
    this.element.querySelector('strong')!.textContent = this.looking === 'gt3' ? 'GT3' : name;
    this.element.querySelector<HTMLButtonElement>('.is-left')!.disabled = index === 0;
    this.element.querySelector<HTMLButtonElement>('.is-right')!.disabled = index === GARAGE_IDS.length - 1;
  }
}
