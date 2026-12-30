import './CarColour.css';
import { isGt3, type CarId } from '../physics/carSpecs';
import { CAR_COLOURS, COLOUR_IDS, isCarNumber, isColour, teamFor, type ColourId } from '../vehicles/carColours';

// A cor e o número do carro do jogador, guardados no aparelho. Enquanto não
// escolhe um número, vale o que vem com a cor.

const STORAGE_KEY = 'racing-lab-car-colour';
const NUMBER_KEY = 'racing-lab-car-number';
/** Carros com cor própria: começam nela e guardam a deles à parte dos outros. */
const SIGNATURE: Partial<Record<CarId, ColourId>> = { lacerta: 'verde', carmim: 'vermelho', vespera: 'amarelo' };

export class CarColour {
  /** Carro que os botões de cor pintam agora. */
  car: CarId = 'gt3';
  /** Cor escolhida para os carros comuns; `null` enquanto o jogador não escolhe nenhuma. */
  private value: ColourId | null = null;
  private readonly own: Partial<Record<CarId, ColourId>> = { ...SIGNATURE };
  /** Número escolhido, o mesmo em todos os carros; `null` usa o da cor. */
  number: string | null = null;
  onChange: () => void = () => {};
  private readonly pickers: HTMLElement[] = [];
  /** Número que as fileiras mostram agora. */
  private shown = CAR_COLOURS.laranja.team.number as string;

  constructor() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (isColour(saved)) this.value = saved;
      const number = localStorage.getItem(NUMBER_KEY);
      if (isCarNumber(number)) this.number = number;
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

  /** Uma fileira de cores e o número; pode haver mais de uma na tela, sempre iguais. */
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
      button.setAttribute('aria-label', label);
      button.addEventListener('click', () => this.choose(id));
      picker.append(button);
    }
    // O número: um botão por algarismo, e cada toque passa para o seguinte.
    const plate = document.createElement('div');
    plate.className = 'number-picker';
    plate.setAttribute('role', 'group');
    plate.innerHTML = '<span aria-hidden="true">Nº</span>';
    for (const place of [0, 1]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.digit = String(place);
      button.addEventListener('click', () => this.turn(place));
      plate.append(button);
    }
    const whole = document.createElement('div');
    whole.className = 'car-picker';
    whole.append(picker, plate);
    this.pickers.push(whole);
    return whole;
  }

  /** Marca a cor em uso e apaga as que já são de outro na sala. */
  show(current: ColourId, taken: readonly ColourId[]) {
    this.shown = teamFor(current, this.number).number;
    for (const plate of this.pickers.map((picker) => picker.querySelector<HTMLElement>('.number-picker')!)) {
      // Só os GT3 levam número pintado.
      plate.hidden = !isGt3(this.car);
      plate.setAttribute('aria-label', `Número do carro: ${this.shown}`);
      for (const button of plate.querySelectorAll('button')) {
        const place = Number(button.dataset.digit);
        button.textContent = this.shown[place];
        button.setAttribute('aria-label', `${place ? 'Segundo' : 'Primeiro'} algarismo do número: ${this.shown[place]}. Toque para mudar.`);
      }
    }
    for (const button of this.pickers.flatMap((picker) => [...picker.querySelectorAll<HTMLButtonElement>('button[data-colour]')])) {
      const id = button.dataset.colour as ColourId;
      button.setAttribute('aria-pressed', String(id === current));
      button.disabled = taken.includes(id);
    }
  }

  private turn(place: number) {
    const digits = [...this.shown];
    digits[place] = String((Number(digits[place]) + 1) % 10);
    this.number = digits.join('');
    try { localStorage.setItem(NUMBER_KEY, this.number); } catch { /* sem salvar */ }
    this.onChange();
  }

  private choose(id: ColourId) {
    const own = this.car in SIGNATURE;
    if (own) this.own[this.car] = id;
    else this.value = id;
    try { localStorage.setItem(own ? `${STORAGE_KEY}-${this.car}` : STORAGE_KEY, id); } catch { /* sem salvar */ }
    this.onChange();
  }
}
