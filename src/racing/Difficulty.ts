import type { Skills } from './DriverProfile';
import './Difficulty.css';

// A dificuldade do adversário, escolhida pelo jogador. Nenhum nível mexe no
// carro dele, que é sempre igual ao do jogador: muda só o piloto.

export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert' | 'adaptive';

export interface Level {
  skills: Skills;
  /** 1 é o ritmo da linha de frenagem. */
  pace: number;
  /** Pilota no limite do carro; o ritmo passa a ser o de `expertPace.ts`. */
  expert?: boolean;
  /** Volta média, medida em simulação, para mostrar no menu. */
  lapMs: number;
}

/** Níveis fixos. Se os limites do carro mudarem, é preciso medir `lapMs` de novo. */
export const LEVELS: Record<Exclude<Difficulty, 'adaptive'>, Level> = {
  easy: { skills: { steering: 45, braking: 50, aggression: 25 }, pace: 0.8, lapMs: 122000 },
  medium: { skills: { steering: 65, braking: 65, aggression: 45 }, pace: 0.9, lapMs: 114000 },
  hard: { skills: { steering: 82, braking: 82, aggression: 60 }, pace: 1, lapMs: 108000 },
  expert: { skills: { steering: 97, braking: 97, aggression: 90 }, pace: 1, expert: true, lapMs: 97500 },
};
/** Nos níveis fixos ele erra por igual em toda curva, não onde o jogador costuma errar. */
export const LEVEL_TROUBLE = 0.3;

const NAMES: ReadonlyArray<[Difficulty, string]> = [
  ['easy', 'FÁCIL'], ['medium', 'MÉDIO'], ['hard', 'DIFÍCIL'], ['expert', 'MUITO DIFÍCIL'], ['adaptive', 'ADAPTATIVA'],
];
const STORAGE_KEY = 'racing-lab-difficulty';

export class DifficultyPicker {
  /** Duas setas com o nível no meio, para a tela de configuração. A escolha fica salva no aparelho. */
  readonly element = document.createElement('div');
  private index = NAMES.findIndex(([level]) => level === 'adaptive');
  private readonly label = document.createElement('output');

  constructor(private readonly onChange: () => void) {
    try {
      const saved = NAMES.findIndex(([level]) => level === localStorage.getItem(STORAGE_KEY));
      if (saved >= 0) this.index = saved;
    } catch { /* sem armazenamento: começa na adaptativa */ }
    this.element.className = 'difficulty-control';
    this.element.setAttribute('role', 'group');
    this.element.setAttribute('aria-label', 'Dificuldade do adversário');
    this.element.append(this.arrow('‹', 'Nível anterior', -1), this.label, this.arrow('›', 'Próximo nível', 1));
    this.show();
  }

  get value() {
    return NAMES[this.index][0];
  }

  get name() {
    return NAMES[this.index][1].toLowerCase();
  }

  private arrow(text: string, label: string, step: number) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', () => {
      this.index = (this.index + step + NAMES.length) % NAMES.length;
      try { localStorage.setItem(STORAGE_KEY, this.value); } catch { /* a escolha vale só nesta visita */ }
      this.show();
      this.onChange();
    });
    return button;
  }

  private show() {
    this.label.textContent = NAMES[this.index][1];
  }
}
