import type { DrivingInput } from '../physics/VehicleBody';
import type { Direction } from './MenuNavigator';

const STORAGE_KEY = 'racing-lab-gamepad';
/** Folga do analógico, que raramente volta exatamente ao centro. */
const STICK_DEAD_ZONE = 0.08;
/** Maior que 1: mais fino perto do centro, sem perder o fim do curso. */
const STICK_CURVE = 1.6;
const TRIGGER_DEAD_ZONE = 0.04;
/** Nos menus: quanto o analógico precisa sair do centro, e o ritmo de quem segura. */
const MENU_STICK = 0.55;
const REPEAT_AFTER_MS = 420;
const REPEAT_EVERY_MS = 130;
/** Numeração do mapeamento "standard" (Xbox, PlayStation e MFi). */
const BUTTON = { confirm: 0, reverse: 1, camera: 2, lookBack: 3, brake: 6, accelerate: 7, reset: 8, menu: 9, up: 12, down: 13, left: 14, right: 15, shiftDown: 4, shiftUp: 5, flashback: 13, cancel: 1 };

export interface GamepadActions {
  /** A no Xbox, ✕ no PlayStation. */
  confirm(): void;
  /** Analógico esquerdo ou direcional, com repetição para quem segura. */
  navigate(direction: Direction): void;
  /** Analógico direito para cima ou para baixo, a cada quadro: -1 a 1. */
  scroll(amount: number): void;
  camera(): void;
  /** Direcional para baixo. */
  flashback(): void;
  /** B no Xbox, ○ no PlayStation: na pista é a ré. */
  cancel(): void;
  reset(): void;
  menu(): void;
  /** LB/L1 e RB/R1: -1 ou 1. */
  shift(step: -1 | 1): void;
  /** O controle passou a comandar, ou deixou de comandar. */
  activeChanged(active: boolean): void;
}

/**
 * Controle de videogame (Bluetooth ou cabo). Os navegadores só mostram o
 * controle depois do primeiro botão apertado.
 */
export class GamepadControls {
  readonly element = document.createElement('div');
  private readonly toggleButton: HTMLButtonElement;
  private readonly status: HTMLElement;
  private enabled = true;
  private isActive = false;
  private pressed: boolean[] = [];
  private held: Direction | null = null;
  private repeatAt = 0;
  /** O B que saiu de um menu não pode virar ré enquanto não for solto. */
  private reverseBlocked = false;
  /** Retrovisor: vale só enquanto o botão está apertado. */
  lookBack = false;
  /** Analógico direito, que move a câmera. */
  readonly look = { x: 0, y: 0 };
  private wakeLock: WakeLockSentinel | null = null;
  private readonly onVisibility = () => {
    // O sistema solta o bloqueio de tela quando o jogo sai da frente.
    if (document.visibilityState === 'visible' && this.isActive) void this.keepScreenOn();
  };

  constructor(private readonly actions: GamepadActions) {
    this.element.className = 'gamepad-settings';
    this.element.innerHTML = `
      <div class="settings-row"><span>Controle de videogame</span><button type="button"></button></div>
      <p></p>`;
    this.toggleButton = this.element.querySelector('button')!;
    this.status = this.element.querySelector('p')!;
    try {
      this.enabled = localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
      // Armazenamento indisponível: fica ligado.
    }
    this.toggleButton.addEventListener('click', () => {
      this.enabled = !this.enabled;
      try {
        localStorage.setItem(STORAGE_KEY, this.enabled ? 'on' : 'off');
      } catch {
        // Sem armazenamento, a escolha vale só nesta visita.
      }
      this.poll();
    });
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  get active() {
    return this.isActive;
  }

  /** Chamado a cada quadro; sem controle no comando, devolve `undefined`. */
  poll(): DrivingInput | undefined {
    const pad = navigator.getGamepads?.().find((item) => item?.connected) ?? null;
    this.setActive(this.enabled && pad !== null);
    this.describe(pad);
    if (!pad || !this.enabled) {
      this.pressed = [];
      this.lookBack = false;
      this.look.x = this.look.y = 0;
      return undefined;
    }

    const down = pad.buttons.map((button) => button.pressed);
    const tapped = (index: number) => down[index] && this.pressed[index] === false;
    const confirm = tapped(BUTTON.confirm);
    const camera = tapped(BUTTON.camera), reset = tapped(BUTTON.reset), menu = tapped(BUTTON.menu);
    const gearDown = tapped(BUTTON.shiftDown), gearUp = tapped(BUTTON.shiftUp);
    const flashback = tapped(BUTTON.flashback), cancel = tapped(BUTTON.cancel);
    this.pressed = down;
    this.lookBack = down[BUTTON.lookBack] ?? false;
    this.look.x = pad.axes[2] ?? 0;
    this.look.y = pad.axes[3] ?? 0;
    if (confirm) this.actions.confirm();
    if (camera) this.actions.camera();
    if (cancel) this.actions.cancel();
    if (flashback) this.actions.flashback();
    if (reset) this.actions.reset();
    if (menu) this.actions.menu();
    if (gearDown) this.actions.shift(-1);
    if (gearUp) this.actions.shift(1);
    this.navigate(down, pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    if (Math.abs(this.look.y) > 0.3) this.actions.scroll(this.look.y);
    if (!down[BUTTON.reverse]) this.reverseBlocked = false;

    const trigger = (index: number) => {
      const value = pad.buttons[index]?.value ?? 0;
      return value > TRIGGER_DEAD_ZONE ? value : 0;
    };
    const throttle = trigger(BUTTON.accelerate), brakeAmount = trigger(BUTTON.brake);
    const x = pad.axes[0] ?? 0;
    const tilt = Math.max(0, Math.abs(x) - STICK_DEAD_ZONE) / (1 - STICK_DEAD_ZONE);
    return {
      left: down[BUTTON.left] ?? false,
      right: down[BUTTON.right] ?? false,
      accelerate: throttle > 0,
      brake: brakeAmount > 0,
      reverse: !this.reverseBlocked && (down[BUTTON.reverse] ?? false),
      // Analógico parado: valem as setas do direcional, com a entrada progressiva.
      steering: tilt > 0 ? Math.sign(x) * Math.min(1, tilt) ** STICK_CURVE : undefined,
      throttle,
      brakeAmount,
    };
  }

  /** Chame quando o B for usado em um menu. */
  blockReverse() {
    this.reverseBlocked = true;
  }

  private navigate(down: boolean[], x: number, y: number) {
    let direction: Direction | null = down[BUTTON.up] ? 'up' : down[BUTTON.down] ? 'down'
      : down[BUTTON.left] ? 'left' : down[BUTTON.right] ? 'right' : null;
    if (!direction && Math.max(Math.abs(x), Math.abs(y)) > MENU_STICK) {
      direction = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
    }
    const now = performance.now();
    if (direction && (direction !== this.held || now >= this.repeatAt)) {
      this.repeatAt = now + (direction !== this.held ? REPEAT_AFTER_MS : REPEAT_EVERY_MS);
      this.actions.navigate(direction);
    }
    this.held = direction;
  }

  private describe(pad: Gamepad | null) {
    const button = this.enabled ? 'LIGADO' : 'DESLIGADO';
    const status = !this.enabled
      ? 'Os botões da tela continuam valendo.'
      : pad
        ? 'Conectado. Analógico esquerdo vira, o direito move a câmera, gatilhos aceleram e freiam, X/□ troca a câmera, Y/△ segurado olha para trás, B/○ é ré, direcional para baixo abre o flashback, Select reinicia, Start pausa e volta à pista. Nos menus, analógico ou direcional escolhe, A/✕ confirma, B/○ volta e o analógico direito rola a lista.'
        : 'Pareie o controle por Bluetooth e aperte um botão dele.';
    if (this.toggleButton.textContent !== button) this.toggleButton.textContent = button;
    if (this.status.textContent !== status) this.status.textContent = status;
  }

  private setActive(active: boolean) {
    if (active === this.isActive) return;
    this.isActive = active;
    if (active) void this.keepScreenOn();
    else {
      void this.wakeLock?.release().catch(() => {});
      this.wakeLock = null;
    }
    this.actions.activeChanged(active);
  }

  /** Sem toques na tela o iPhone a apagaria no meio da volta. */
  private async keepScreenOn() {
    try {
      this.wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      // Não suportado ou recusado: vale o tempo de tela do aparelho.
    }
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.onVisibility);
    void this.wakeLock?.release().catch(() => {});
  }
}
