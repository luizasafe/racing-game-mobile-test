import type { DrivingInput } from '../physics/VehiclePhysics';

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

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'touch-controls';
    this.element.setAttribute('aria-label', 'Controles de direção');

    const steering = document.createElement('div');
    steering.className = 'control-cluster steering-cluster';
    const pedals = document.createElement('div');
    pedals.className = 'control-cluster pedal-cluster';

    this.addButton(steering, 'left', '◀', 'Virar à esquerda');
    this.addButton(steering, 'right', '▶', 'Virar à direita');
    this.addButton(pedals, 'brake', 'FREIO', 'Frear');
    this.addButton(pedals, 'accelerate', 'ACELERAR', 'Acelerar');
    this.addButton(pedals, 'reverse', 'RÉ', 'Marcha à ré');
    steering.dataset.steeringCluster = 'true';
    this.element.append(steering, pedals);
  }

  private addButton(
    parent: HTMLElement,
    key: Exclude<keyof DrivingInput, 'steering'>,
    label: string,
    accessibleName: string,
  ) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `drive-button drive-${key}`;
    button.textContent = label;
    button.setAttribute('aria-label', accessibleName);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('contextmenu', (event) => event.preventDefault());

    const setPressed = (pressed: boolean) => {
      this.state[key] = pressed;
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
    const steering = this.element.querySelector<HTMLElement>('[data-steering-cluster]');
    if (steering) steering.hidden = enabled;
    this.state.left = false;
    this.state.right = false;
  }

  getInput(): DrivingInput {
    return { ...this.state };
  }

  releaseAll() {
    this.state.left = false;
    this.state.right = false;
    this.state.accelerate = false;
    this.state.brake = false;
    this.state.reverse = false;
    this.element.querySelectorAll('.drive-button').forEach((button) => {
      button.classList.remove('is-active');
      button.setAttribute('aria-pressed', 'false');
    });
  }

  dispose() {
    this.releaseAll();
    this.cleanups.forEach((cleanup) => cleanup());
    this.element.remove();
  }
}
