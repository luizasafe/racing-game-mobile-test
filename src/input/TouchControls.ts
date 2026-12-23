import type { DrivingInput } from '../physics/VehicleBody';

type Command = Exclude<keyof DrivingInput, 'steering'>;

const MODE_KEY = 'racing-lab-controls-v1';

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
  /** Botão do menu que troca entre acelerador automático e manual. */
  readonly toggleButton = document.createElement('button');
  private automatic = true;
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
    zones.dataset.steering = 'true';
    this.addButton(zones, 'left', '◀', 'Virar à esquerda', 'steer-zone');
    this.addButton(zones, 'right', '▶', 'Virar à direita', 'steer-zone');

    const steering = document.createElement('div');
    steering.className = 'control-cluster steering-cluster';
    steering.dataset.steering = 'true';
    const pedals = document.createElement('div');
    pedals.className = 'control-cluster pedal-cluster';

    this.addButton(steering, 'left', '◀', 'Virar à esquerda');
    this.addButton(steering, 'right', '▶', 'Virar à direita');
    this.addButton(pedals, 'brake', 'FREIO', 'Frear');
    this.addButton(pedals, 'accelerate', 'ACELERAR', 'Acelerar');
    this.addButton(pedals, 'reverse', 'RÉ', 'Marcha à ré');

    // No automático há um freio em cada canto: um polegar vira, o outro freia.
    const corners = document.createElement('div');
    corners.className = 'corner-pedals';
    this.addButton(corners, 'brake', 'FREIO', 'Frear');
    this.addButton(corners, 'reverse', 'RÉ', 'Marcha à ré');
    this.addButton(corners, 'brake', 'FREIO', 'Frear');
    this.element.append(zones, steering, pedals, corners);

    try {
      this.automatic = localStorage.getItem(MODE_KEY) !== 'manual';
    } catch {
      // Armazenamento indisponível: fica no automático.
    }
    this.toggleButton.type = 'button';
    this.toggleButton.addEventListener('click', () => this.setAutomatic(!this.automatic));
    document.addEventListener('visibilitychange', this.onVisibility);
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
  }

  /** Tira o acelerador automático até o próximo toque. */
  stop() {
    this.started = false;
  }

  private addButton(
    parent: HTMLElement,
    key: Command,
    label: string,
    accessibleName: string,
    className = 'drive-button',
  ) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `${className} drive-${key}`;
    const caption = document.createElement('span');
    caption.textContent = label;
    button.appendChild(caption);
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
    this.element.querySelectorAll<HTMLElement>('[data-steering]').forEach((steering) => {
      steering.hidden = enabled;
    });
    this.state.left = false;
    this.state.right = false;
  }

  getInput(): DrivingInput {
    const input = { ...this.state };
    if (this.automatic) input.accelerate = this.started && !input.brake && !input.reverse;
    return input;
  }

  releaseAll() {
    this.state.left = false;
    this.state.right = false;
    this.state.accelerate = false;
    this.state.brake = false;
    this.state.reverse = false;
    this.element.querySelectorAll('button').forEach((button) => {
      button.classList.remove('is-active');
      button.setAttribute('aria-pressed', 'false');
    });
  }

  dispose() {
    this.releaseAll();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.cleanups.forEach((cleanup) => cleanup());
    this.element.remove();
  }
}
