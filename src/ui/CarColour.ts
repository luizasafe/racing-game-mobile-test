import './CarColour.css';
import type { CarId } from '../physics/carSpecs';
import { CAR_COLOURS, COLOUR_IDS, isColour, type ColourId } from '../vehicles/carColours';

// A cor do carro do jogador, guardada no aparelho. O número vem junto com a cor.

const STORAGE_KEY = 'racing-lab-car-colour';
/** Carros com cor própria: começam nela e guardam a deles à parte dos outros. */
const SIGNATURE: Partial<Record<CarId, ColourId>> = { lacerta: 'verde' };

export class CarColour {
  /** Carro que os botões de cor pintam agora. */
  car: CarId = 'gt3';
  /** Cor escolhida para os carros comuns; `null` enquanto o jogador não escolhe nenhuma. */
  private value: ColourId | null = null;
  private readonly own: Partial<Record<CarId, ColourId>> = { ...SIGNATURE };
  onChange: () => void = () => {};
  private readonly pickers: HTMLElement[] = [];

  constructor() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (isColour(saved)) this.value = saved;
      for (const id of Object.keys(SIGNATURE) as CarId[]) {
        const colour = localStorage.getItem(`${STORAGE_KEY}-${id}`);
        if (isColour(colour)) this.own[id] = colour;
      }
    } catch { /* armazenamento bloqueado */ }
  }

  /** Cor escolhida para um carro; `null` se nenhuma. */
  of(car: CarId) {
    return this.own[car] ?? this.value;
  }

  /** Uma fileira de cores; pode haver mais de uma na tela, sempre iguais. */
  createPicker() {
    const picker = document.createElement('div');
    picker.className = 'colour-picker';
    picker.setAttribute('role', 'group');
    picker.setAttribute('aria-label', 'Cor do carro');
    for (const id of COLOUR_IDS) {
      const { label, team } = CAR_COLOURS[id], button = document.createElement('button');
      button.type = 'button';
      button.dataset.colour = id;
      button.style.background = team.base;
      button.setAttribute('aria-label', `${label}, número ${team.number}`);
      button.addEventListener('click', () => this.choose(id));
      picker.append(button);
    }
    this.pickers.push(picker);
    return picker;
  }

  /** Marca a cor em uso e apaga as que já são de outro na sala. */
  show(current: ColourId, taken: readonly ColourId[]) {
    for (const button of this.pickers.flatMap((picker) => [...picker.querySelectorAll('button')])) {
      const id = button.dataset.colour as ColourId;
      button.setAttribute('aria-pressed', String(id === current));
      button.disabled = taken.includes(id);
    }
  }

  private choose(id: ColourId) {
    const own = this.car in SIGNATURE;
    if (own) this.own[this.car] = id;
    else this.value = id;
    try { localStorage.setItem(own ? `${STORAGE_KEY}-${this.car}` : STORAGE_KEY, id); } catch { /* sem salvar */ }
    this.onChange();
  }
}
