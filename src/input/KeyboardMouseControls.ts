import type { DrivingInput } from '../physics/VehicleBody';
import { IS_COMPUTER } from '../graphics/quality';
import { savedSwitch, settingsRow } from '../ui/SettingsMenu';

// Teclado e mouse, para jogar no computador. O volante das teclas gira aos poucos, como
// nas setas do celular. O mouse olha em volta e, se o jogador ligar, também vira o carro.

type Command = 'left' | 'right' | 'accelerate' | 'brake' | 'reverse' | 'lookBack';

const DRIVING: Record<string, Command> = {
  KeyW: 'accelerate', ArrowUp: 'accelerate', KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyR: 'reverse', KeyB: 'lookBack',
};

/** Quanto da largura da tela o mouse arrasta para a vista ficar de costas, e a folga de um clique. */
const LOOK_DRAG = 0.3, LOOK_SLACK = 8;
/** Direção pelo mouse: parte de cada lado do centro que leva o volante ao fim, folga e curva. */
const MOUSE_REACH = 0.3, MOUSE_DEAD = 0.02, MOUSE_CURVE = 1.4;

export interface KeyboardActions {
  camera(): void;
  flashback(): void;
  /** Q e E: marcha no manual. */
  shift(step: -1 | 1): void;
  /** Esc ou P: pausa, ou volta uma tela. */
  menu(): void;
  /** Enter: o botão principal da tela; devolve `false` se não havia o que fazer. */
  confirm(): boolean;
  /** O jogador está pilotando, sem menu por cima. */
  driving(): boolean;
  /** O teclado passou a comandar, ou deixou de comandar. */
  activeChanged(active: boolean): void;
}

export class KeyboardMouseControls {
  readonly element = document.createElement('div');
  private isActive = false;
  private readonly held = new Set<string>();
  private mouseSteering = false;
  /** Posição do mouse, de -1 (esquerda) a 1 (direita). */
  private pointerX = 0;
  private readonly mouseButtons = new Set<number>();
  private drag: { x: number } | null = null;
  private lookAngle: number | null = null;
  private readonly cleanups: Array<() => void> = [];

  constructor(private readonly surface: HTMLElement, private readonly actions: KeyboardActions) {
    this.element.className = 'keyboard-settings';
    const list = document.createElement('p');
    list.textContent = 'W/S ou ↑/↓ aceleram e freiam, A/D ou ←/→ viram, R é ré. C troca a câmera, B segurado olha para trás, F abre o flashback, Q/E trocam a marcha no manual, Esc ou P pausa. Enter confirma. Arraste o mouse para olhar em volta. Com a direção pelo mouse, o carro segue o ponteiro, o botão esquerdo acelera e o direito freia.';
    this.element.append(settingsRow('Dirigir com o mouse',
      savedSwitch('racing-lab-mouse-steering', (on) => { this.mouseSteering = on; this.releaseAll(); })), list);

    const listen = <K extends keyof WindowEventMap>(type: K, run: (event: WindowEventMap[K]) => void) => {
      addEventListener(type, run);
      this.cleanups.push(() => removeEventListener(type, run));
    };
    listen('keydown', (event) => this.keyDown(event));
    listen('keyup', (event) => { this.held.delete(event.code); });
    listen('blur', () => this.releaseAll());
    // Um dedo na tela devolve os botões de toque.
    listen('touchstart', () => this.setActive(false));
    listen('pointerdown', (event) => {
      if (event.pointerType !== 'mouse' || !this.onTrack(event.target) || !this.actions.driving()) return;
      if (this.mouseSteering) {
        if (!this.isActive) this.setActive(true);
        this.mouseButtons.add(event.button);
      } else if (event.button === 0) this.drag = { x: event.clientX };
    });
    listen('pointermove', (event) => {
      if (event.pointerType !== 'mouse') return;
      const box = this.surface.getBoundingClientRect();
      this.pointerX = Math.max(-1, Math.min(1, (event.clientX - box.left - box.width / 2) / (box.width * MOUSE_REACH || 1)));
      if (!this.drag) return;
      const moved = event.clientX - this.drag.x;
      if (this.lookAngle === null && Math.abs(moved) < LOOK_SLACK) return;
      this.lookAngle = Math.max(-1, Math.min(1, moved / (box.width * LOOK_DRAG || 1))) * Math.PI;
    });
    const lift = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      this.mouseButtons.delete(event.button);
      this.drag = this.lookAngle = null;
    };
    listen('pointerup', lift);
    listen('pointercancel', lift);

    // No computador o jogo já começa pelo teclado: o carro só acelera quando mandam.
    if (IS_COMPUTER && matchMedia('(hover: hover) and (pointer: fine)').matches) this.setActive(true);
  }

  get active() {
    return this.isActive;
  }

  get lookBack() {
    return this.pressing('lookBack');
  }

  /** O mesmo formato do analógico direito, para a câmera. */
  get look() {
    return this.lookAngle === null ? null : { x: Math.sin(this.lookAngle), y: -Math.cos(this.lookAngle) };
  }

  /** Alguma tecla ou botão de pilotagem apertado: passa à frente do controle de videogame parado. */
  get busy() {
    return this.held.size > 0 || this.mouseButtons.size > 0;
  }

  /** Para os lados, na escolha do flashback. */
  get sideways() {
    return Number(this.pressing('right')) - Number(this.pressing('left'));
  }

  getInput(): DrivingInput | undefined {
    if (!this.isActive) return undefined;
    const input: DrivingInput = {
      left: this.pressing('left'),
      right: this.pressing('right'),
      accelerate: this.pressing('accelerate') || this.mouseButtons.has(0),
      brake: this.pressing('brake') || this.mouseButtons.has(2),
      reverse: this.pressing('reverse'),
    };
    // As teclas de virar passam à frente do mouse.
    if (this.mouseSteering && !input.left && !input.right) {
      const reach = Math.max(0, Math.abs(this.pointerX) - MOUSE_DEAD) / (1 - MOUSE_DEAD);
      input.steering = Math.sign(this.pointerX) * reach ** MOUSE_CURVE;
    }
    return input;
  }

  releaseAll() {
    this.held.clear();
    this.mouseButtons.clear();
    this.drag = this.lookAngle = null;
  }

  dispose() {
    this.cleanups.forEach((cleanup) => cleanup());
  }

  private pressing(command: Command) {
    for (const code of this.held) if (DRIVING[code] === command) return true;
    return false;
  }

  /** A pista, e não um botão ou painel por cima dela. */
  private onTrack(target: EventTarget | null) {
    return target instanceof HTMLCanvasElement && this.surface.contains(target)
      || target instanceof Element && target.matches('.look-zone, .steer-zone');
  }

  private setActive(active: boolean) {
    if (active === this.isActive) return;
    this.isActive = active;
    this.releaseAll();
    this.actions.activeChanged(active);
  }

  private keyDown(event: KeyboardEvent) {
    const { code, target } = event;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type !== 'range')) return;
    if (code === 'Escape' || code === 'KeyP') {
      if (!event.repeat) this.actions.menu();
      return;
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      // Com um botão marcado pelo Tab, o Enter é dele.
      if (target instanceof HTMLButtonElement && target.matches(':focus-visible')) return;
      if (!event.repeat && this.actions.confirm()) event.preventDefault();
      return;
    }
    const command = DRIVING[code];
    const tap = code === 'KeyC' ? () => this.actions.camera()
      : code === 'KeyF' ? () => this.actions.flashback()
        : code === 'KeyQ' ? () => this.actions.shift(-1)
          : code === 'KeyE' ? () => this.actions.shift(1) : null;
    if (!command && !tap) return;
    // Nos menus, as setas continuam com a barra de volume e a rolagem.
    if (!this.actions.driving()) return;
    event.preventDefault();
    this.setActive(true);
    if (command) this.held.add(code);
    else if (!event.repeat) tap!();
  }
}
