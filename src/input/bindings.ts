// Que tecla e que botão do controle fazem cada coisa. O jogador troca em "Botões e
// teclas" (BindingsPanel.ts); só o que ele mudou fica diferente do padrão.

export type Device = 'keyboard' | 'gamepad';

/** As ações, na ordem da lista: [chave, nome na tela]. */
export const KEY_ACTIONS = [
  ['accelerate', 'Acelerar'], ['brake', 'Frear e ré'], ['left', 'Virar à esquerda'], ['right', 'Virar à direita'],
  ['camera', 'Trocar câmera'], ['lookBack', 'Olhar para trás'], ['flashback', 'Flashback'],
  ['shiftUp', 'Subir marcha'], ['shiftDown', 'Descer marcha'], ['pause', 'Pausa'],
] as const;
export const PAD_ACTIONS = [
  ...KEY_ACTIONS.slice(0, -1) as readonly (readonly [Exclude<KeyAction, 'pause'>, string])[],
  ['reset', 'Reiniciar'],
] as const;
export type KeyAction = typeof KEY_ACTIONS[number][0];
export type PadAction = Exclude<KeyAction, 'pause'> | 'reset';

const KEY_DEFAULTS: Record<KeyAction, readonly string[]> = {
  accelerate: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  camera: ['KeyC'], lookBack: ['KeyB'], flashback: ['KeyF'], shiftUp: ['KeyE'], shiftDown: ['KeyQ'], pause: ['KeyP'],
};
/** Numeração do mapeamento "standard" (Xbox, PlayStation e MFi). */
const PAD_DEFAULTS: Record<PadAction, number> = {
  accelerate: 7, brake: 6, left: 14, right: 15, camera: 2, lookBack: 3, flashback: 13, shiftUp: 5, shiftDown: 4, reset: 8,
};
const PAD_NAMES = ['A / ✕', 'B / ○', 'X / □', 'Y / △', 'LB / L1', 'RB / R1', 'LT / L2', 'RT / R2', 'Select', 'Start', 'L3', 'R3', 'Direcional ↑', 'Direcional ↓', 'Direcional ←', 'Direcional →'];

const KEY_NAMES: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Espaço',
  ShiftLeft: 'Shift esq.', ShiftRight: 'Shift dir.', Backspace: 'Apagar', CapsLock: 'Caps Lock',
};

const STORAGE_KEY = 'racing-lab-bindings-v1';

interface Saved {
  keys?: Partial<Record<KeyAction, string[]>>;
  pad?: Partial<Record<PadAction, number>>;
  /** O que está escrito na tecla, no teclado de quem escolheu. */
  names?: Record<string, string>;
}

export class Bindings {
  private saved: Saved = {};

  constructor() {
    try { this.saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {}; } catch { /* vale o padrão */ }
  }

  keys(action: KeyAction): readonly string[] {
    return this.saved.keys?.[action] ?? KEY_DEFAULTS[action];
  }

  button(action: PadAction): number {
    return this.saved.pad?.[action] ?? PAD_DEFAULTS[action];
  }

  keyAction(code: string): KeyAction | undefined {
    return KEY_ACTIONS.find(([action]) => this.keys(action).includes(code))?.[0];
  }

  /** Esc cancela, Enter confirma e Tab anda pelos botões; Ctrl e Alt são do navegador. */
  static reserved(code: string) {
    return /^(Escape|Enter|NumpadEnter|Tab|Control|Alt|Meta|OS|F\d)/.test(code);
  }

  /** A tecla passa a ser a única da ação. Quem a usava e ficou sem nenhuma herda as antigas. */
  setKey(action: KeyAction, code: string, name: string) {
    const before = this.keys(action);
    const keys = { ...this.saved.keys, [action]: [code] };
    for (const [other] of KEY_ACTIONS) {
      if (other === action || !this.keys(other).includes(code)) continue;
      const left = this.keys(other).filter((key) => key !== code);
      keys[other] = left.length ? left : before.filter((key) => key !== code);
    }
    this.saved.keys = keys;
    this.saved.names = { ...this.saved.names, [code]: name };
    this.save();
  }

  /** Botão já usado: as duas ações trocam entre si. */
  setButton(action: PadAction, button: number) {
    const before = this.button(action);
    const pad = { ...this.saved.pad };
    for (const [other] of PAD_ACTIONS) if (other !== action && this.button(other) === button) pad[other] = before;
    pad[action] = button;
    this.saved.pad = pad;
    this.save();
  }

  restore(device: Device) {
    if (device === 'keyboard') delete this.saved.keys;
    else delete this.saved.pad;
    this.save();
  }

  describe(device: Device, action: KeyAction | PadAction): string {
    if (device === 'gamepad') {
      const button = this.button(action as PadAction);
      return PAD_NAMES[button] ?? `Botão ${button + 1}`;
    }
    return this.keys(action as KeyAction).map((code) => KEY_NAMES[code]
      ?? this.saved.names?.[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ')).join('  ·  ');
  }

  private save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.saved)); } catch { /* vale só nesta visita */ }
  }
}
