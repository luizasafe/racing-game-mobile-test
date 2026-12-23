import type { DrivingInput, VehicleState } from '../physics/VehicleBody';

// Som do motor, das marcas e dos pneus, todo sintetizado pelo Web Audio.
// Lê apenas o estado que o veículo já expõe (velocidade, posição, rotação)
// e o acelerador. Não altera a física.

const IDLE_RPM = 850;
const LAUNCH_RPM = 2600;
const REDLINE_RPM = 7200;
// Velocidade (km/h) em que cada marcha chega ao limite. Só afeta o som.
const GEAR_TOPS_KMH = [55, 95, 130, 165, 210];
const SHIFT_DIP_SECONDS = 0.18;
const MASTER_VOLUME = 0.8;

// Chave de ativação: o iPhone só libera som após um toque do usuário.
const UNLOCK_EVENTS = ['pointerup', 'touchend', 'click'] as const;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function gearForSpeed(speedKmh: number) {
  for (let i = 0; i < GEAR_TOPS_KMH.length; i++) {
    if (speedKmh <= GEAR_TOPS_KMH[i]) return i + 1;
  }
  return GEAR_TOPS_KMH.length;
}

function rpmForSpeed(speedKmh: number, gear: number) {
  const low = gear === 1 ? 0 : GEAR_TOPS_KMH[gear - 2];
  const high = GEAR_TOPS_KMH[gear - 1];
  const fraction = clamp((speedKmh - low) / (high - low), 0, 1);
  return LAUNCH_RPM + fraction * (REDLINE_RPM - LAUNCH_RPM);
}

export class EngineAudio {
  readonly toggleButton: HTMLButtonElement;

  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private squealFilter: BiquadFilterNode | null = null;
  private squealGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private squealSource: AudioBufferSourceNode | null = null;

  private enabled = true;
  private unlocked = false;
  private resuming = false;
  private rpm = IDLE_RPM;
  private gear = 1;
  private previousGear = 0;
  private previousPosition: { x: number; z: number } | null = null;

  private readonly unlockHandler = (event: Event) => {
    // O toque no próprio botão SOM é tratado pelo clique, para não desligar o som logo após ligar.
    if (event.target instanceof Node && this.toggleButton.contains(event.target)) return;
    this.unlock();
  };

  constructor(parent: HTMLElement) {
    this.toggleButton = document.createElement('button');
    this.toggleButton.type = 'button';
    this.toggleButton.className = 'sound-toggle';
    this.toggleButton.style.cssText = [
      'position:absolute', 'top:10px', 'left:calc(50% + 48px)', 'z-index:5',
      'min-width:44px', 'min-height:32px', 'padding:4px 8px',
      'border:1px solid rgba(255,255,255,.28)', 'border-radius:8px',
      'background:rgba(8,13,22,.72)', 'color:#e4bd70', 'font:800 10px system-ui,sans-serif',
      'letter-spacing:.06em',
    ].join(';');
    this.toggleButton.addEventListener('click', () => this.toggle());
    parent.appendChild(this.toggleButton);
    this.refreshButton();

    for (const type of UNLOCK_EVENTS) {
      document.addEventListener(type, this.unlockHandler, { capture: true });
    }
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  update(delta: number, state: VehicleState, input: DrivingInput) {
    if (!this.context || !this.engineOsc || !this.engineFilter || !this.engineGain || !this.squealGain || !this.squealFilter) return;
    if (this.context.state !== 'running') {
      // Após uma interrupção (ligação, troca de app) o iOS pode suspender o contexto.
      if (!this.resuming && document.visibilityState === 'visible') {
        this.resuming = true;
        void this.context.resume().finally(() => { this.resuming = false; });
      }
      return;
    }

    const speed = Math.abs(state.speedKmh);
    const drivetrain = state.drivetrain;
    const throttle = drivetrain?.throttle ?? (input.accelerate ? 1 : 0);

    // Rotações: sobem rápido com o acelerador e caem mais devagar.
    const gear = drivetrain?.gear ?? gearForSpeed(speed);
    let target: number;
    if (speed < 3) target = throttle ? 3800 : IDLE_RPM;
    else target = rpmForSpeed(speed, gear);
    const rate = target > this.rpm ? 5 : 3;
    this.rpm += (target - this.rpm) * (1 - Math.exp(-rate * delta));
    // Com motor simulado, o som usa o giro real do carro.
    if (drivetrain) this.rpm = drivetrain.rpm;

    const now = this.context.currentTime;
    // Quatro cilindros: dois pulsos de ignição por volta do motor.
    const firingHz = (this.rpm / 60) * 2;
    this.engineOsc.frequency.setTargetAtTime(firingHz, now, 0.02);
    const rpmNorm = clamp((this.rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM), 0, 1);
    this.engineFilter.frequency.setTargetAtTime(380 + rpmNorm * 1500 + throttle * 900, now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.08 + throttle * 0.1 + rpmNorm * 0.04, now, 0.05);

    // Troca de marcha: uma pequena queda de potência e um estalo.
    if (this.previousGear !== 0 && gear !== this.gear && speed > 5) {
      this.playShift();
    }
    this.gear = gear;
    this.previousGear = gear;

    this.updateSqueal(delta, state, speed, now);
  }

  setEnabled(value: boolean) {
    this.enabled = value;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(value ? MASTER_VOLUME : 0, this.context.currentTime, 0.05);
    }
    this.refreshButton();
  }

  toggle() {
    // Primeiro toque: só liga o som, sem alternar.
    if (!this.unlocked) {
      this.unlock();
      this.setEnabled(true);
      return;
    }
    this.setEnabled(!this.enabled);
  }

  dispose() {
    for (const type of UNLOCK_EVENTS) document.removeEventListener(type, this.unlockHandler, { capture: true });
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.engineOsc?.stop();
    this.squealSource?.stop();
    void this.context?.close();
    this.toggleButton.remove();
  }

  private readonly onVisibility = () => {
    if (!this.context) return;
    if (document.visibilityState === 'visible') void this.context.resume();
    else void this.context.suspend();
  };

  private unlock() {
    if (this.unlocked) return;
    const AudioContextClass = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    // Safari (iOS 16.4+): 'playback' toca mesmo com a chave de silêncio ligada.
    const audioSession = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (audioSession) audioSession.type = 'playback';

    this.context = new AudioContextClass();
    this.unlocked = true;
    for (const type of UNLOCK_EVENTS) document.removeEventListener(type, this.unlockHandler, { capture: true });
    void this.context.resume();
    this.buildGraph(this.context);
    this.refreshButton();
  }

  private buildGraph(context: AudioContext) {
    const master = context.createGain();
    master.gain.value = this.enabled ? MASTER_VOLUME : 0;
    master.connect(context.destination);
    this.master = master;

    // Motor: onda de dente de serra com harmônicos, filtrada para soar como motor.
    const harmonics = 10;
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let n = 1; n <= harmonics; n++) imag[n] = 1 / n;
    const wave = context.createPeriodicWave(real, imag);
    const engineOsc = context.createOscillator();
    engineOsc.setPeriodicWave(wave);
    engineOsc.frequency.value = firingHzFor(IDLE_RPM);
    const engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 400;
    engineFilter.Q.value = 2.5;
    const engineGain = context.createGain();
    engineGain.gain.value = 0.08;
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();
    this.engineOsc = engineOsc;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;

    // Ruído branco compartilhado: base do chiado dos pneus e das trocas de marcha.
    const noiseBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = noiseBuffer;

    const squealFilter = context.createBiquadFilter();
    squealFilter.type = 'bandpass';
    squealFilter.frequency.value = 2000;
    squealFilter.Q.value = 6;
    const squealGain = context.createGain();
    squealGain.gain.value = 0;
    const squealSource = context.createBufferSource();
    squealSource.buffer = noiseBuffer;
    squealSource.loop = true;
    squealSource.connect(squealFilter).connect(squealGain).connect(master);
    squealSource.start();
    this.squealSource = squealSource;
    this.squealFilter = squealFilter;
    this.squealGain = squealGain;
  }

  private updateSqueal(delta: number, state: VehicleState, speed: number, now: number) {
    if (!this.squealGain || !this.squealFilter) return;
    const x = state.position.x;
    const z = state.position.z;
    const previous = this.previousPosition;
    this.previousPosition = { x, z };
    if (!previous || delta < 0.001 || delta > 0.2) {
      this.squealGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    // Velocidade no plano, em m/s.
    const vx = (x - previous.x) / delta;
    const vz = (z - previous.z) / delta;
    // Direção para onde o carro aponta (eixo -Z local girado pelo quaternion).
    const q = state.rotation;
    let fx = -2 * q.w * q.y - 2 * q.z * q.x;
    let fz = -1 + 2 * (q.x * q.x + q.y * q.y);
    const flen = Math.hypot(fx, fz) || 1;
    fx /= flen; fz /= flen;

    const forward = vx * fx + vz * fz;
    const lateral = Math.hypot(vx - fx * forward, vz - fz * forward);
    // Salto grande de posição (reinício do veículo) não conta como derrapagem.
    if (lateral > 60) {
      this.squealGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const slip = clamp((lateral - 1.2) / 4, 0, 1) * clamp(speed / 25, 0, 1);
    this.squealGain.gain.setTargetAtTime(slip * 0.12, now, 0.08);
    this.squealFilter.frequency.setTargetAtTime(1800 + slip * 700, now, 0.1);
  }

  private playShift() {
    if (!this.context || !this.noiseBuffer || !this.engineGain || !this.master) return;
    const now = this.context.currentTime;
    // Corte breve no motor, como numa troca real.
    this.engineGain.gain.cancelScheduledValues(now);
    this.engineGain.gain.setValueAtTime(0.03, now);
    this.engineGain.gain.linearRampToValueAtTime(0.14, now + SHIFT_DIP_SECONDS);

    // Estalo da caixa: ruído curto e filtrado.
    const source = this.context.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = this.context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 1.2;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now);
    source.stop(now + 0.09);
  }

  private refreshButton() {
    if (!this.unlocked) {
      this.toggleButton.textContent = 'SOM: TOQUE';
      this.toggleButton.setAttribute('aria-label', 'Ativar som do jogo');
      return;
    }
    this.toggleButton.textContent = this.enabled ? 'SOM ON' : 'SOM OFF';
    this.toggleButton.setAttribute('aria-label', this.enabled ? 'Desligar som' : 'Ligar som');
  }
}

function firingHzFor(rpm: number) {
  return (rpm / 60) * 2;
}
