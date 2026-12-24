import { QUALITIES, type QualityLevel } from '../graphics/quality';
import { savedSwitch, settingsRow } from './SettingsMenu';

// Seção "Gráficos" do menu de opções: o nível geral e a sombra do sol, à parte.
// As escolhas ficam guardadas no aparelho, então celular e computador têm cada um a sua.

const LEVELS: ReadonlyArray<[QualityLevel, string, string]> = [
  ['low', 'BAIXO', 'Mais leve: imagem menos nítida, sem a grama alta e retrovisores simples.'],
  ['medium', 'MÉDIO', 'Um pouco mais leve: imagem e sombra menos nítidas e grama alta só perto do carro.'],
  ['high', 'ALTO', 'O gráfico completo do jogo.'],
];
const STORAGE_KEY = 'racing-lab-graphics-level';

export class GraphicsOptions {
  readonly element = document.createElement('section');
  private level: QualityLevel = 'high';
  private shadowsOn = true;
  private readonly buttons = document.createElement('div');
  private readonly note = document.createElement('p');

  /** `onChange` é chamado a cada troca feita no menu, não ao abrir o jogo. */
  constructor(onChange: () => void) {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      this.level = LEVELS.find(([level]) => level === saved)?.[0] ?? 'high';
    } catch { /* armazenamento bloqueado: começa no alto */ }

    this.buttons.className = 'choice-buttons';
    this.buttons.setAttribute('role', 'group');
    this.buttons.setAttribute('aria-label', 'Qualidade dos gráficos');
    for (const [level, label] of LEVELS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.level = level;
      button.textContent = label;
      button.addEventListener('click', () => {
        if (level === this.level) return;
        this.level = level;
        try { localStorage.setItem(STORAGE_KEY, level); } catch { /* a escolha vale só nesta sessão */ }
        this.show();
        onChange();
      });
      this.buttons.append(button);
    }

    let ready = false;
    const shadows = savedSwitch('racing-lab-shadows', (on) => {
      this.shadowsOn = on;
      if (ready) onChange();
    }, { initial: true, labels: ['LIGADAS', 'DESLIGADAS'] });
    ready = true;

    const title = document.createElement('h3');
    title.textContent = 'GRÁFICOS';
    this.element.className = 'graphics-options';
    this.element.append(title, settingsRow('Qualidade', this.buttons), this.note, settingsRow('Sombras', shadows));
    this.show();
  }

  get quality() { return QUALITIES[this.level]; }
  get shadows() { return this.shadowsOn; }
  /** Para o relatório da volta. */
  get summary() {
    return `${LEVELS.find(([level]) => level === this.level)![1].toLowerCase()}, sombras ${this.shadowsOn ? 'ligadas' : 'desligadas'}`;
  }

  private show() {
    this.note.textContent = LEVELS.find(([level]) => level === this.level)![2];
    this.buttons.querySelectorAll('button').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.level === this.level));
    });
  }
}
