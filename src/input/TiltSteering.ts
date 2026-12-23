import type { TouchControls } from './TouchControls';

type OrientationPermission = 'granted' | 'denied';

export class TiltSteering {
  readonly element: HTMLDivElement;
  readonly toggleButton: HTMLButtonElement;
  private enabled = false;
  private listening = false;
  private calibrateOnNextReading = false;
  private neutral = 0;
  private raw = 0;
  private steering = 0;
  private sensitivity = 22;
  private status: HTMLElement;
  private modeButton: HTMLButtonElement;
  private permissionButton: HTMLButtonElement;
  private calibrateButton: HTMLButtonElement;
  private sensitivityInput: HTMLInputElement;
  private readonly controls: TouchControls;
  private readonly onOrientation = (event: DeviceOrientationEvent) => {
    if (event.gamma === null || event.beta === null) return;
    const angle = screen.orientation?.angle ?? (typeof window.orientation === 'number' ? window.orientation : 0);
    if (angle === 90) this.raw = -event.beta;
    else if (angle === 270) this.raw = event.beta;
    else if (angle === 180) this.raw = -event.gamma;
    else this.raw = event.gamma;
    if (this.calibrateOnNextReading) {
      this.calibrateOnNextReading = false;
      this.neutral = this.raw;
      this.steering = 0;
      this.status.textContent = 'SENSOR ATIVO · CENTRO CALIBRADO';
    }
  };

  constructor(controls: TouchControls) {
    this.controls = controls;
    this.element = document.createElement('div');
    this.element.className = 'tilt-controls';
    this.element.hidden = true;
    this.toggleButton = document.createElement('button');
    this.toggleButton.type = 'button';
    this.toggleButton.className = 'tilt-toggle';
    this.toggleButton.textContent = 'DIREÇÃO';
    this.toggleButton.setAttribute('aria-expanded', 'false');
    this.toggleButton.addEventListener('click', () => this.setPanelOpen(this.element.hidden));
    this.element.innerHTML = `
      <div class="tilt-heading"><strong>DIREÇÃO</strong><span data-tilt-status>TOQUE ATIVO</span></div>
      <div class="tilt-actions">
        <button type="button" data-tilt-mode>USAR GIROSCÓPIO</button>
        <button type="button" data-tilt-permission>ATIVAR SENSOR</button>
        <button type="button" data-tilt-calibrate>CALIBRAR CENTRO</button>
      </div>
      <label class="tilt-sensitivity">Sensibilidade <output data-tilt-value>22°</output>
        <input data-tilt-sensitivity type="range" min="10" max="40" value="22" step="1">
      </label>`;
    this.status = this.element.querySelector('[data-tilt-status]')!;
    this.modeButton = this.element.querySelector('[data-tilt-mode]')!;
    this.permissionButton = this.element.querySelector('[data-tilt-permission]')!;
    this.calibrateButton = this.element.querySelector('[data-tilt-calibrate]')!;
    this.sensitivityInput = this.element.querySelector('[data-tilt-sensitivity]')!;
    this.modeButton.addEventListener('click', () => {
      if (!this.listening) {
        this.status.textContent = 'ATIVE O SENSOR PRIMEIRO';
        return;
      }
      this.setEnabled(!this.enabled);
    });
    this.permissionButton.addEventListener('click', () => void this.enableSensor());
    this.calibrateButton.addEventListener('click', () => {
      this.neutral = this.raw;
      this.steering = 0;
      this.status.textContent = this.enabled ? 'CENTRO CALIBRADO' : 'CENTRO SALVO';
    });
    this.sensitivityInput.addEventListener('input', () => {
      this.sensitivity = Number(this.sensitivityInput.value);
      this.element.querySelector<HTMLOutputElement>('[data-tilt-value]')!.value = `${this.sensitivity}°`;
    });
    this.refresh();
  }

  private async enableSensor() {
    try {
      const deviceOrientation = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
        requestPermission?: () => Promise<OrientationPermission>;
      };
      if (deviceOrientation.requestPermission) {
        const permission = await deviceOrientation.requestPermission();
        if (permission !== 'granted') throw new Error('Permissão negada');
      }
      window.addEventListener('deviceorientation', this.onOrientation, true);
      this.listening = true;
      this.calibrateOnNextReading = true;
      this.setEnabled(true);
      this.status.textContent = 'AGUARDANDO SENSOR…';
    } catch {
      this.status.textContent = 'SENSOR BLOQUEADO · VERIFIQUE O SAFARI';
    }
    this.refresh();
  }

  setPanelOpen(open: boolean) {
    if (this.element.hidden === !open) return;
    this.element.hidden = !open;
    this.toggleButton.textContent = open ? 'FECHAR' : 'DIREÇÃO';
    this.toggleButton.setAttribute('aria-expanded', String(open));
  }

  private setEnabled(enabled: boolean) {
    this.enabled = enabled && this.listening;
    this.steering = 0;
    this.controls.setTiltMode(this.enabled);
    this.modeButton.textContent = this.enabled ? 'USAR TOQUE' : 'USAR GIROSCÓPIO';
    this.status.textContent = this.enabled ? 'GIROSCÓPIO ATIVO' : 'TOQUE ATIVO';
    this.refresh();
  }

  private refresh() {
    this.permissionButton.hidden = this.listening;
    this.calibrateButton.disabled = !this.listening;
    this.modeButton.disabled = !this.listening;
    this.sensitivityInput.disabled = !this.listening;
  }

  getSteering(delta: number): number | undefined {
    if (!this.enabled) return undefined;
    const difference = this.neutral - this.raw;
    const deadZone = 2.2;
    const adjusted = Math.abs(difference) <= deadZone
      ? 0
      : Math.sign(difference) * (Math.abs(difference) - deadZone);
    const target = Math.max(-1, Math.min(1, adjusted / Math.max(1, this.sensitivity - deadZone)));
    this.steering += (target - this.steering) * (1 - Math.exp(-12 * Math.max(0, delta)));
    return this.steering;
  }

  dispose() {
    window.removeEventListener('deviceorientation', this.onOrientation, true);
    this.toggleButton.remove();
    this.element.remove();
  }
}
