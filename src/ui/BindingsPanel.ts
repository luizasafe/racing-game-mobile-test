import { Bindings, KEY_ACTIONS, PAD_ACTIONS, type Device, type KeyAction, type PadAction } from '../input/bindings';
import { settingsRow } from './SettingsMenu';
import { switchWords } from './switchWords';

// "Botões e teclas": o jogador toca em uma ação e aperta a tecla ou o botão novo.

export class BindingsPanel {
  readonly element = document.createElement('div');
  private device: Device;
  private pending: KeyAction | PadAction | null = null;
  private readonly note = document.createElement('p');
  private readonly lists = new Map<Device, HTMLElement>();
  private readonly buttons: Array<{ device: Device; action: KeyAction | PadAction; button: HTMLButtonElement }> = [];
  private warning = '';
  /** Acende o aparelho mostrado; só existe onde dá para escolher. */
  private label = () => {};
  /** A última tecla escolhida: o soltar dela não pode apertar o botão marcado. */
  private swallow = '';

  constructor(private readonly bindings: Bindings, withKeyboard: boolean) {
    this.element.className = 'bindings-panel';
    this.device = withKeyboard ? 'keyboard' : 'gamepad';
    if (withKeyboard) {
      const which = document.createElement('button');
      which.type = 'button';
      this.label = () => switchWords(which, ['TECLADO', 'CONTROLE'], this.device === 'keyboard');
      which.addEventListener('click', () => this.show(this.device === 'keyboard' ? 'gamepad' : 'keyboard'));
      this.label();
      this.element.append(settingsRow('Mostrar', which));
    }
    this.element.append(this.note);
    for (const device of ['keyboard', 'gamepad'] as const) {
      const list = document.createElement('div');
      for (const [action, name] of device === 'keyboard' ? KEY_ACTIONS : PAD_ACTIONS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.id = `${device}-${action}`;
        button.addEventListener('click', () => {
          this.pending = this.pending === action ? null : action;
          this.warning = '';
          this.render();
        });
        this.buttons.push({ device, action, button });
        list.append(settingsRow(name, button));
      }
      this.lists.set(device, list);
      this.element.append(list);
    }
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.textContent = 'RESTAURAR PADRÃO';
    restore.dataset.id = 'restore';
    restore.addEventListener('click', () => {
      this.pending = null;
      this.warning = '';
      this.bindings.restore(this.device);
      this.render();
    });
    this.element.append(restore);

    // Na captura, antes de o resto do jogo ouvir a tecla.
    addEventListener('keydown', (event) => this.keyDown(event), true);
    addEventListener('keyup', (event) => {
      if (event.code !== this.swallow) return;
      this.swallow = '';
      event.preventDefault();
    }, true);
    this.render();
  }

  /** Mostra os botões do controle ou as teclas. */
  show(device: Device) {
    this.device = device;
    this.pending = null;
    this.warning = '';
    this.label();
    this.render();
  }

  /** O controle está esperando o botão novo. */
  get waitingButton() {
    return this.device === 'gamepad' && this.waiting;
  }

  /** O botão apertado no controle; Start cancela. */
  pickButton(button: number) {
    if (!this.waitingButton) return;
    if (button !== 9 && button !== 16) this.bindings.setButton(this.pending as PadAction, button);
    this.pending = null;
    this.render();
  }

  /** Fechar a tela ou voltar cancela a espera. */
  private get waiting() {
    if (this.pending && !this.element.getClientRects().length) {
      this.pending = null;
      this.render();
    }
    return this.pending !== null;
  }

  private keyDown(event: KeyboardEvent) {
    if (!this.waiting) return;
    const { code } = event;
    // Atalhos do navegador continuam valendo.
    if (event.ctrlKey || event.metaKey || event.altKey || /^(F\d|Tab)/.test(code)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (code === 'Escape') this.pending = null;
    else if (this.device !== 'keyboard') return;
    else if (Bindings.reserved(code) || !code) this.warning = 'Essa tecla é reservada. Escolha outra.';
    else {
      this.bindings.setKey(this.pending as KeyAction, code, event.key.length === 1 ? event.key.toUpperCase() : event.key);
      this.swallow = code;
      this.pending = null;
      this.warning = '';
    }
    this.render();
  }

  private render() {
    for (const { device, action, button } of this.buttons) {
      const waiting = device === this.device && action === this.pending;
      button.textContent = waiting ? 'APERTE…' : this.bindings.describe(device, action);
      button.setAttribute('aria-pressed', String(waiting));
    }
    for (const [device, list] of this.lists) list.hidden = device !== this.device;
    this.note.textContent = this.warning || (this.device === 'keyboard'
      ? this.pending ? 'Aperte a tecla nova. Esc cancela.' : 'Escolha uma ação e aperte a tecla nova. Esc sempre pausa e Enter confirma.'
      : this.pending ? 'Aperte o botão novo no controle. Start cancela.' : 'Escolha uma ação e aperte o botão novo no controle. O analógico vira, o da direita move a câmera e Start pausa. Nos menus, A/✕ confirma e B/○ volta.');
  }
}
