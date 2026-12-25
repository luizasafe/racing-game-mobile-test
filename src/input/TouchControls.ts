import type { DrivingInput } from '../physics/VehicleBody';
import { SteeringWheel } from './SteeringWheel';

type Command = 'left' | 'right' | 'accelerate' | 'brake' | 'reverse';

const MODE_KEY = 'racing-lab-controls-v1';
const STEERING_KEY = 'racing-lab-steering-v1';

/** Quanto da largura da tela o dedo precisa arrastar para a vista ficar de costas. */
const LOOK_SWIPE = 0.3;
/** Folga, em pixels: um toque parado não mexe a câmera. */
const LOOK_SLACK = 8;

const svg = (body: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
const chevron = (path: string) =>
  svg(`<path d="${path}" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`);
/** Sapata de pedal com ranhuras; a haste fica em cima. */
const pedal = (x: number, width: number) => svg(`<path d="M24 3v8" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
  <rect x="${x}" y="11" width="${width}" height="34" rx="6" fill="none" stroke="currentColor" stroke-width="3"/>
  <path d="M${x + 6} 20h${width - 12}M${x + 6} 28h${width - 12}M${x + 6} 36h${width - 12}" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`);

const MIRROR_ICON = svg(`<path d="M7 16h34c2 0 3 2 3 4l-2 8c-.5 2.5-2 4-4.5 4h-27c-2.5 0-4-1.5-4.5-4l-2-8c0-2 1-4 3-4Z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>
  <path d="M24 16V9M15 24h13" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`);

/** Desenhos próprios dos botões. */
const ICONS: Record<Command, string> = {
  left: chevron('M29 11 16 24l13 13'),
  right: chevron('M19 11l13 13-13 13'),
  brake: pedal(8, 32),
  accelerate: pedal(14, 20),
  reverse: '<b>R</b>',
};

export class TouchControls {
  readonly element: HTMLDivElement;
  private readonly state: DrivingInput = {
    left: false,
    right: false,
    accelerate: false,
    brake: false,
    reverse: false,
  };
  private readonly cleanups: Array<() => void> = [];
  /** Retrovisor: vale enquanto o botão está apertado. */
  lookBack = false;
  /** Ângulo da vista arrastada com o dedo, em radianos; `null` sem dedo arrastando. */
  private lookSwipe: number | null = null;
  private swipe: { id: number; x: number } | null = null;
  private readonly mirrorButton = document.createElement('button');
  /** Botão do menu que troca entre acelerador automático e manual. */
  readonly toggleButton = document.createElement('button');
  private automatic = true;
  /** Botão do menu que troca entre toque (setas) e volante. */
  readonly wheelButton = document.createElement('button');
  private useWheel = false;
  private tilt = false;
  private readonly wheel = new SteeringWheel(() => { this.started = true; });
  /** No automático, o carro só sai depois do primeiro toque do piloto. */
  private started = false;
  private readonly onVisibility = () => {
    if (document.visibilityState === 'hidden') this.stop();
  };

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'touch-controls';
    this.element.setAttribute('aria-label', 'Controles de direção');

    // Automático: cada metade da tela vira para o seu lado.
    const zones = document.createElement('div');
    zones.className = 'steer-zones';
    this.addButton(zones, 'left', 'Virar à esquerda', 'steer-zone');
    this.addButton(zones, 'right', 'Virar à direita', 'steer-zone');

    const steering = document.createElement('div');
    steering.className = 'control-cluster steering-cluster';
    const pedals = document.createElement('div');
    pedals.className = 'control-cluster pedal-cluster';

    this.addButton(steering, 'left', 'Virar à esquerda');
    this.addButton(steering, 'right', 'Virar à direita');
    this.addButton(pedals, 'brake', 'Frear');
    this.addButton(pedals, 'accelerate', 'Acelerar');
    this.addButton(pedals, 'reverse', 'Marcha à ré');

    // No automático há um freio em cada canto: um polegar vira, o outro freia.
    const corners = document.createElement('div');
    corners.className = 'corner-pedals';
    this.addButton(corners, 'brake', 'Frear', 'drive-button left-brake');
    this.addButton(corners, 'reverse', 'Marcha à ré');
    this.addButton(corners, 'brake', 'Frear');
    // No volante, o lado esquerdo é dele: o freio fica só à direita.
    // A parte de cima da tela gira a câmera; fica acima das metades de direção.
    const lookZone = this.createLookZone();
    this.createMirrorButton();
    this.element.append(zones, lookZone, steering, pedals, corners, this.wheel.element, this.mirrorButton);

    try {
      this.automatic = localStorage.getItem(MODE_KEY) !== 'manual';
      this.useWheel = localStorage.getItem(STEERING_KEY) === 'wheel';
    } catch {
      // Armazenamento indisponível: fica no automático.
    }
    this.toggleButton.type = 'button';
    this.toggleButton.addEventListener('click', () => this.setAutomatic(!this.automatic));
    this.wheelButton.type = 'button';
    this.wheelButton.addEventListener('click', () => this.setWheel(!this.useWheel));
    document.addEventListener('visibilitychange', this.onVisibility);
    this.applyMode();
  }

  /** O mesmo formato do analógico direito, para a câmera. */
  get look() {
    return this.lookSwipe === null ? null : { x: Math.sin(this.lookSwipe), y: -Math.cos(this.lookSwipe) };
  }

  private createLookZone() {
    const zone = document.createElement('div');
    zone.className = 'look-zone';
    const begin = (id: number, x: number) => { this.swipe ??= { id, x }; };
    const move = (id: number, x: number) => {
      if (this.swipe?.id !== id) return;
      const dx = x - this.swipe.x;
      if (this.lookSwipe === null && Math.abs(dx) < LOOK_SLACK) return;
      const share = dx / (this.element.clientWidth * LOOK_SWIPE || 1);
      this.lookSwipe = Math.max(-1, Math.min(1, share)) * Math.PI;
    };
    const end = (id: number) => {
      if (this.swipe?.id !== id) return;
      this.swipe = null;
      this.lookSwipe = null;
    };
    // Dedos pelos eventos de toque, que o Safari manda mesmo com outro dedo na direção.
    const touches = (run: (touch: Touch) => void) => (event: TouchEvent) => {
      for (const touch of event.changedTouches) run(touch);
    };
    zone.addEventListener('touchstart', touches((t) => begin(t.identifier, t.clientX)), { passive: true });
    zone.addEventListener('touchmove', touches((t) => move(t.identifier, t.clientX)), { passive: true });
    zone.addEventListener('touchend', touches((t) => end(t.identifier)), { passive: true });
    zone.addEventListener('touchcancel', touches((t) => end(t.identifier)), { passive: true });
    zone.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'mouse') return;
      event.preventDefault();
      zone.setPointerCapture(event.pointerId);
      begin(-1, event.clientX);
    });
    zone.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse') move(-1, event.clientX); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      zone.addEventListener(type, (event) => { if (event.pointerType === 'mouse') end(-1); });
    }
    return zone;
  }

  private createMirrorButton() {
    const button = this.mirrorButton;
    button.type = 'button';
    button.className = 'mirror-button';
    button.innerHTML = MIRROR_ICON;
    button.setAttribute('aria-label', 'Retrovisor: segure para olhar para trás');
    button.setAttribute('aria-pressed', 'false');
    const set = (pressed: boolean) => () => this.setLookBack(pressed);
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    button.addEventListener('touchstart', set(true), { passive: true });
    button.addEventListener('touchend', set(false), { passive: true });
    button.addEventListener('touchcancel', set(false), { passive: true });
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      this.setLookBack(true);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) button.addEventListener(type, set(false));
  }

  private setLookBack(pressed: boolean) {
    this.lookBack = pressed;
    this.mirrorButton.classList.toggle('is-active', pressed);
    this.mirrorButton.setAttribute('aria-pressed', String(pressed));
  }

  private setWheel(useWheel: boolean) {
    this.useWheel = useWheel;
    try {
      localStorage.setItem(STEERING_KEY, useWheel ? 'wheel' : 'touch');
    } catch {
      // Sem armazenamento, a escolha vale só nesta visita.
    }
    this.releaseAll();
    this.stop();
    this.applyMode();
  }

  private setAutomatic(automatic: boolean) {
    this.automatic = automatic;
    try {
      localStorage.setItem(MODE_KEY, automatic ? 'auto' : 'manual');
    } catch {
      // Sem armazenamento, a escolha vale só nesta visita.
    }
    this.releaseAll();
    this.stop();
    this.applyMode();
  }

  private applyMode() {
    this.element.classList.toggle('is-automatic', this.automatic);
    this.toggleButton.textContent = this.automatic ? 'AUTOMÁTICO' : 'MANUAL';
    this.element.classList.toggle('is-wheel', this.useWheel);
    this.wheelButton.textContent = this.useWheel ? 'VOLANTE' : 'TOQUE';
  }

  /** Largada: no automático, o carro sai sem esperar um toque. */
  start() {
    this.started = true;
  }

  /** Tira o acelerador automático até o próximo toque. */
  stop() {
    this.started = false;
  }

  private addButton(
    parent: HTMLElement,
    key: Command,
    accessibleName: string,
    className = 'drive-button',
  ) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `${className} drive-${key}`;
    const face = document.createElement('span');
    face.innerHTML = ICONS[key];
    button.appendChild(face);
    button.setAttribute('aria-label', accessibleName);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('contextmenu', (event) => event.preventDefault());

    const setPressed = (pressed: boolean) => {
      this.state[key] = pressed;
      if (pressed) this.started = true;
      button.classList.toggle('is-active', pressed);
      button.setAttribute('aria-pressed', String(pressed));
    };
    const press = (event: PointerEvent) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      setPressed(true);
    };
    const release = (event: PointerEvent) => {
      if (event.cancelable) event.preventDefault();
      setPressed(false);
    };
    // O touchstart atualiza o comando mesmo quando o Safari cancela o
    // pointerdown do segundo toque para impedir a lupa nativa.
    const touchPress = () => setPressed(true);
    const touchRelease = () => setPressed(false);

    button.addEventListener('touchstart', touchPress, { passive: true });
    button.addEventListener('touchend', touchRelease, { passive: true });
    button.addEventListener('touchcancel', touchRelease, { passive: true });
    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    this.cleanups.push(() => {
      button.removeEventListener('touchstart', touchPress);
      button.removeEventListener('touchend', touchRelease);
      button.removeEventListener('touchcancel', touchRelease);
      button.removeEventListener('pointerdown', press);
      button.removeEventListener('pointerup', release);
      button.removeEventListener('pointercancel', release);
      button.removeEventListener('lostpointercapture', release);
    });
    parent.appendChild(button);
  }

  setTiltMode(enabled: boolean) {
    this.tilt = enabled;
    this.wheel.reset();
    this.element.querySelector<HTMLElement>('.steering-cluster')!.hidden = enabled;
    this.element.classList.toggle('is-tilt', enabled);
    this.state.left = false;
    this.state.right = false;
  }

  getInput(): DrivingInput {
    const input = { ...this.state };
    if (this.automatic) input.accelerate = this.started && !input.brake && !input.reverse;
    if (this.useWheel && !this.tilt) input.steering = this.wheel.read();
    return input;
  }

  releaseAll() {
    this.wheel.reset();
    this.state.left = false;
    this.state.right = false;
    this.state.accelerate = false;
    this.state.brake = false;
    this.state.reverse = false;
    this.element.querySelectorAll('button').forEach((button) => {
      button.classList.remove('is-active');
      button.setAttribute('aria-pressed', 'false');
    });
    this.lookBack = false;
    this.swipe = null;
    this.lookSwipe = null;
  }

  dispose() {
    this.releaseAll();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.cleanups.forEach((cleanup) => cleanup());
    this.element.remove();
  }
}
