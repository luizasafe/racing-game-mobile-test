import type { LobbyQuality } from '../lobby/Lobby';
import { IS_COMPUTER, QUALITIES, type QualityLevel } from '../graphics/quality';
import { savedSwitch, settingsRow } from './SettingsMenu';

// Categoria "Gráficos" das configurações: o nível geral e a sombra do sol, à parte.
// As escolhas ficam guardadas no aparelho, então celular e computador têm cada um a sua.

const LEVELS: ReadonlyArray<[QualityLevel, string, string]> = [
  ['low', 'BAIXO', 'Mais leve: imagem menos nítida, sem a grama alta e retrovisores simples.'],
  ['medium', 'MÉDIO', 'Um pouco mais leve: imagem e sombra menos nítidas e grama alta só perto do carro.'],
  ['high', 'ALTO', 'O gráfico completo do jogo.'],
];
const STORAGE_KEY = 'racing-lab-graphics-level';

/** Fração dos pontos da tela, em cada direção; `null` deixa o jogo ajustar sozinho. */
const RESOLUTIONS: ReadonlyArray<[number | null, string]> = [[null, 'AUTOMÁTICA'], [0.5, '50%'], [0.75, '75%'], [1, '100%']];
const RESOLUTION_KEY = 'racing-lab-resolution';

/** O fundo dos menus tem a sua própria escolha. */
const LOBBIES: ReadonlyArray<[LobbyQuality, string]> = [['fast', 'DESEMPENHO'], ['full', 'QUALIDADE']];
const LOBBY_KEY = 'racing-lab-lobby';

export class GraphicsOptions {
  readonly element = document.createElement('section');
  private level: QualityLevel = 'high';
  private shadowsOn = true;
  private readonly buttons = document.createElement('div');
  private readonly note = document.createElement('p');
  private readonly resolutionNote = document.createElement('p');

  /** No celular o lobby começa leve; no computador, completo. */
  lobby: LobbyQuality = IS_COMPUTER ? 'full' : 'fast';

  /** Resolução escolhida; `null` é a automática. */
  resolution: number | null = null;

  /** `onChange` é chamado a cada troca feita no menu, não ao abrir o jogo; `onLobby`, só na troca do lobby. */
  constructor(onChange: () => void, onLobby: () => void) {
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

    this.element.className = 'graphics-options';
    const hitShake = savedSwitch('racing-lab-hit-shake', (on) => {
      localStorage.setItem('racing-lab-hit-shake', on ? '1' : '0');
    }, { initial: true, labels: ['LIGADO', 'DESLIGADO'] });
    const hitFlash = savedSwitch('racing-lab-hit-flash', (on) => {
      localStorage.setItem('racing-lab-hit-flash', on ? '1' : '0');
    }, { initial: false, labels: ['LIGADO', 'DESLIGADO'] });
    this.element.append(settingsRow('Qualidade', this.buttons), this.note, settingsRow('Resolução', this.resolutionButtons(onChange)), this.resolutionNote, settingsRow('Sombras', shadows), settingsRow('Tremor de batida', hitShake), settingsRow('Flash vermelho', hitFlash), settingsRow('Lobby', this.lobbyButtons(onLobby)));
    this.show();
  }

  private resolutionButtons(onChange: () => void) {
    try {
      const saved = localStorage.getItem(RESOLUTION_KEY);
      this.resolution = RESOLUTIONS.find(([scale]) => String(scale) === saved)?.[0] ?? null;
    } catch { /* armazenamento bloqueado: começa na automática */ }
    const group = document.createElement('div');
    group.className = 'choice-buttons';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Resolução do jogo');
    const buttons = RESOLUTIONS.map(([scale, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.resolution = String(scale);
      button.textContent = label;
      button.addEventListener('click', () => {
        if (scale === this.resolution) return;
        this.resolution = scale;
        try { localStorage.setItem(RESOLUTION_KEY, String(scale)); } catch { /* a escolha vale só nesta sessão */ }
        mark();
        onChange();
      });
      return button;
    });
    const mark = () => {
      for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.resolution === String(this.resolution)));
      this.resolutionNote.textContent = this.resolution === null ? 'O jogo escolhe a nitidez e reduz se os quadros ficarem lentos.'
        : this.resolution === 1 ? 'Toda a nitidez da tela. É a mais pesada: se travar, diminua.'
          : 'Fixa, mesmo se os quadros ficarem lentos. Quanto menor, mais leve e menos nítida.';
    };
    mark();
    group.append(...buttons);
    return group;
  }

  private lobbyButtons(onLobby: () => void) {
    try {
      const saved = localStorage.getItem(LOBBY_KEY);
      this.lobby = LOBBIES.find(([kind]) => kind === saved)?.[0] ?? this.lobby;
    } catch { /* armazenamento bloqueado: fica o padrão do aparelho */ }
    const group = document.createElement('div');
    group.className = 'choice-buttons';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Qualidade do lobby');
    const buttons = LOBBIES.map(([kind, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.lobby = kind;
      button.textContent = label;
      button.addEventListener('click', () => {
        if (kind === this.lobby) return;
        this.lobby = kind;
        try { localStorage.setItem(LOBBY_KEY, kind); } catch { /* a escolha vale só nesta sessão */ }
        mark();
        onLobby();
      });
      return button;
    });
    const mark = () => { for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.lobby === this.lobby)); };
    mark();
    group.append(...buttons);
    return group;
  }

  get quality() { return QUALITIES[this.level]; }
  get shadows() { return this.shadowsOn; }
  /** Para o relatório da volta. */
  get summary() {
    return `${LEVELS.find(([level]) => level === this.level)![1].toLowerCase()}, sombras ${this.shadowsOn ? 'ligadas' : 'desligadas'}, resolução ${RESOLUTIONS.find(([scale]) => scale === this.resolution)![1].toLowerCase()}`;
  }

  private show() {
    this.note.textContent = LEVELS.find(([level]) => level === this.level)![2];
    this.buttons.querySelectorAll('button').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.level === this.level));
    });
  }
}
