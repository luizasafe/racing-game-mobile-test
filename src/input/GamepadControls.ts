import type { DrivingInput } from '../physics/VehicleBody';
import { switchWords } from '../ui/switchWords';
import type { Direction } from './MenuNavigator';
import type { Bindings, PadAction } from './bindings';
import { ShiftPause } from './ShiftPause';

const STORAGE_KEY = 'racing-lab-gamepad';
/** Folga do analógico, que raramente volta exatamente ao centro. */
const STICK_DEAD_ZONE = 0.08;
/** Maior que 1: mais fino perto do centro, sem perder o fim do curso. */
const STICK_CURVE = 1.6;
const TRIGGER_DEAD_ZONE = 0.04;
/** Quanto um analógico precisa sair do centro para outro controle assumir: a folga de um controle parado fica bem abaixo. */
const TAKE_OVER_STICK = 0.5;
/** Nos menus: quanto o analógico precisa sair do centro, e o ritmo de quem segura. */
const MENU_STICK = 0.55;
const REPEAT_AFTER_MS = 420;
const REPEAT_EVERY_MS = 130;
/** Os botões que os menus usam, fixos. O resto o jogador escolhe (bindings.ts). */
const BUTTON = { confirm: 0, cancel: 1, menu: 9, up: 12, down: 13, left: 14, right: 15, previousTab: 4, nextTab: 5 };

export interface GamepadActions {
  /** A no Xbox, ✕ no PlayStation. */
  confirm(): void;
  /** Analógico esquerdo ou direcional, com repetição para quem segura. */
  navigate(direction: Direction): void;
  /** Analógico direito para cima ou para baixo, a cada quadro: -1 a 1. */
  scroll(amount: number): void;
  /** Há um menu ou o flashback na tela: aí A e B são só deles. */
  inMenu(): boolean;
  camera(): void;
  flashback(): void;
  /** B no Xbox, ○ no PlayStation. */
  cancel(): void;
  reset(): void;
  menu(): void;
  /** LB/L1 e RB/R1: -1 ou 1. */
  shift(step: -1 | 1): void;
  /** Os mesmos botões, fixos, para trocar de aba nos menus que têm abas. */
  tab(step: -1 | 1): void;
  /** O controle passou a comandar, ou deixou de comandar. */
  activeChanged(active: boolean): void;
}

/**
 * Controle de videogame (Bluetooth ou cabo). Os navegadores só mostram o
 * controle depois do primeiro botão apertado.
 */
export class GamepadControls {
  readonly element = document.createElement('div');
  /** Tempo mínimo entre duas trocas, para botão que falha. */
  readonly shiftPause = new ShiftPause();
  private readonly toggleButton: HTMLButtonElement;
  private readonly status: HTMLElement;
  private enabled = true;
  private isActive = false;
  private pressed: boolean[] = [];
  /** O controle que comanda, quando há mais de um conectado. */
  private current: number | null = null;
  private connected = 0;
  private isXbox = false;
  /** O motor de vibração do controle que comanda; `null` se o navegador não deixa. */
  private motor: GamepadHapticActuator | null = null;
  /** "Vibração" nas configurações. */
  private rumbleOn = true;
  /** Como cada controle estava no quadro anterior, para notar o que foi mexido. */
  private seen = new Map<number, { down: boolean[]; pushed: boolean[] }>();
  private held: Direction | null = null;
  private repeatAt = 0;
  /** Retrovisor: vale só enquanto o botão está apertado. */
  lookBack = false;
  /** Analógico direito, que move a câmera. */
  readonly look = { x: 0, y: 0 };
  private wakeLock: WakeLockSentinel | null = null;
  private readonly onVisibility = () => {
    // O sistema solta o bloqueio de tela quando o jogo sai da frente.
    if (document.visibilityState === 'visible' && this.isActive) void this.keepScreenOn();
  };

  constructor(
    private readonly bindings: Bindings,
    /** A tela de "Botões e teclas", quando está esperando um botão. */
    private readonly capture: () => { pickButton(button: number): void } | null,
    private readonly actions: GamepadActions,
  ) {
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
    switchWords(this.toggleButton, ['LIGADO', 'DESLIGADO'], this.enabled);
    this.toggleButton.addEventListener('click', () => {
      this.enabled = !this.enabled;
      switchWords(this.toggleButton, ['LIGADO', 'DESLIGADO'], this.enabled);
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

  /** O controle que comanda é de Xbox: os botões de cima se chamam LB e RB. */
  get xbox() {
    return this.isXbox;
  }

  setRumble(on: boolean) {
    this.rumbleOn = on;
    if (!on) void this.motor?.reset?.().catch(() => {});
  }

  /** Vibra o controle no comando: motor grave (`strong`) e agudo (`weak`), de 0 a 1. */
  rumble(strong: number, weak: number, ms: number) {
    if (!this.rumbleOn || !this.isActive) return;
    void this.motor?.playEffect?.('dual-rumble', {
      duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak),
    }).catch(() => {});
  }

  /** Chamado a cada quadro; sem controle no comando, devolve `undefined`. */
  poll(): DrivingInput | undefined {
    const pad = this.pickPad();
    this.setActive(this.enabled && pad !== null);
    this.describe(pad);
    this.shiftPause.use(this.enabled ? pad?.id ?? null : null);
    if (!pad || !this.enabled) {
      this.pressed = [];
      this.lookBack = false;
      this.look.x = this.look.y = 0;
      return undefined;
    }

    const down = pad.buttons.map((button) => button.pressed);
    const tapped = (index: number) => down[index] && this.pressed[index] === false;
    const capture = this.capture();
    if (capture) {
      const chosen = down.findIndex((_, index) => tapped(index));
      this.pressed = down;
      this.lookBack = false;
      this.look.x = this.look.y = 0;
      // O botão que ainda está apertado não pode andar pelo menu no quadro seguinte.
      this.navigate(down, pad.axes[0] ?? 0, pad.axes[1] ?? 0, false);
      if (chosen >= 0) capture.pickButton(chosen);
      return { left: false, right: false, accelerate: false, brake: false, reverse: false };
    }
    const inMenu = this.actions.inMenu();
    /** A ação do jogador, que não vale quando o botão está servindo ao menu. */
    const chose = (action: PadAction) => {
      const index = this.bindings.button(action);
      return tapped(index) && !(inMenu && (index === BUTTON.confirm || index === BUTTON.cancel));
    };
    const confirm = tapped(BUTTON.confirm), cancel = tapped(BUTTON.cancel), menu = tapped(BUTTON.menu);
    const camera = chose('camera'), reset = chose('reset'), flashback = chose('flashback');
    const shifted = (action: PadAction) => {
      const index = this.bindings.button(action);
      return this.shiftPause.accepts(index, chose(action), down[index] ?? false);
    };
    const gearDown = shifted('shiftDown'), gearUp = shifted('shiftUp');
    const previousTab = tapped(BUTTON.previousTab), nextTab = tapped(BUTTON.nextTab);
    this.pressed = down;
    this.lookBack = down[this.bindings.button('lookBack')] ?? false;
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
    if (previousTab) this.actions.tab(-1);
    if (nextTab) this.actions.tab(1);
    this.navigate(down, pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    if (Math.abs(this.look.y) > 0.3) this.actions.scroll(this.look.y);

    const trigger = (index: number) => {
      const value = pad.buttons[index]?.value ?? 0;
      return value > TRIGGER_DEAD_ZONE ? value : 0;
    };
    const value = (action: PadAction) => trigger(this.bindings.button(action));
    const throttle = value('accelerate'), brakeAmount = value('brake');
    const x = pad.axes[0] ?? 0;
    const tilt = Math.max(0, Math.abs(x) - STICK_DEAD_ZONE) / (1 - STICK_DEAD_ZONE);
    return {
      left: down[this.bindings.button('left')] ?? false,
      right: down[this.bindings.button('right')] ?? false,
      accelerate: throttle > 0,
      brake: brakeAmount > 0,
      reverse: false,
      // Analógico parado: valem os botões de virar, com a entrada progressiva.
      steering: tilt > 0 ? Math.sign(x) * Math.min(1, tilt) ** STICK_CURVE : undefined,
      throttle,
      brakeAmount,
    };
  }

  /**
   * Comanda o último controle em que um botão foi apertado ou um analógico
   * empurrado. Só a mudança conta: botão preso ou analógico torto num controle
   * esquecido não tomam o lugar de quem está jogando.
   */
  private pickPad(): Gamepad | null {
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((item): item is Gamepad => !!item?.connected);
    const before = this.seen;
    this.seen = new Map();
    const touched: Gamepad[] = [];
    for (const pad of pads) {
      const down = pad.buttons.map((button) => button.pressed);
      const pushed = pad.axes.slice(0, 4).map((axis) => Math.abs(axis) > TAKE_OVER_STICK);
      const last = before.get(pad.index);
      this.seen.set(pad.index, { down, pushed });
      // Um controle que acabou de aparecer só conta pelos botões.
      if (down.some((is, i) => is && !last?.down[i]) || (last && pushed.some((is, i) => is && !last.pushed[i]))) touched.push(pad);
    }
    const current = pads.find((pad) => pad.index === this.current);
    // Mexidos no mesmo quadro: fica quem já comandava.
    const chosen = (current && touched.includes(current) ? current : touched[0]) ?? current ?? pads[0] ?? null;
    if (chosen && chosen.index !== this.current) {
      // O aperto que trocou de controle também vale como comando.
      this.pressed = before.get(chosen.index)?.down ?? [];
    }
    this.current = chosen?.index ?? null;
    this.isXbox = /xbox|xinput|045e/i.test(chosen?.id ?? '');
    this.motor = chosen?.vibrationActuator ?? null;
    this.connected = pads.length;
    return chosen;
  }

  private navigate(down: boolean[], x: number, y: number, fire = true) {
    let direction: Direction | null = down[BUTTON.up] ? 'up' : down[BUTTON.down] ? 'down'
      : down[BUTTON.left] ? 'left' : down[BUTTON.right] ? 'right' : null;
    if (!direction && Math.max(Math.abs(x), Math.abs(y)) > MENU_STICK) {
      direction = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
    }
    const now = performance.now();
    if (fire && direction && (direction !== this.held || now >= this.repeatAt)) {
      this.repeatAt = now + (direction !== this.held ? REPEAT_AFTER_MS : REPEAT_EVERY_MS);
      this.actions.navigate(direction);
    }
    this.held = direction;
  }

  private describe(pad: Gamepad | null) {
    const status = !this.enabled
      ? 'Os botões da tela continuam valendo.'
      : pad
        ? `${this.connected > 1 ? `${this.connected} controles conectados: vale o último que você mexer.` : 'Conectado.'} O analógico esquerdo vira e o direito move a câmera. Veja e troque os botões em "Botões do controle".${this.motor ? '' : ' Aqui o navegador não deixa o controle vibrar.'}`
        : 'Pareie o controle por Bluetooth e aperte um botão dele.';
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
