import { switchWords } from '../ui/switchWords';
import type { DrivingInput, VehicleState } from '../physics/VehicleBody';
import { Gt3Sound } from './Gt3Sound';
import { type EngineProfile, GT3_ENGINE, engineFor } from './engineSynth';
import { IDLE_RPM, Gearbox } from './gearbox';
import { RainSound } from './RainSound';
import { LobbyMusic } from './LobbyMusic';
import { MenuSounds } from './MenuSounds';
import { RaceEngineer } from './RaceEngineer';

// Liga o som ao jogo. Lê apenas o estado que o veículo expõe e o acelerador; não altera a física.
// Com motor simulado (GT3), usa a rotação, a marcha, o acelerador e o escorregamento reais.

// Volume escolhido no menu, de 0 a 10. O ganho cresce ao quadrado, que soa mais
// uniforme; o nível 8 (padrão) é o volume que o jogo sempre teve.
const VOLUME_STORAGE_KEY = 'racing-lab-volume';
const DEFAULT_LEVEL = 8;
const gainForLevel = (level: number) => (level / 10) ** 2 * 1.25;
// O engenheiro não segue o volume geral (só o SOM ligado ou não): quem joga com o carro baixo
// ainda precisa ouvi-lo. O valor é o ganho do volume geral padrão.
const VOICE_GAIN = gainForLevel(DEFAULT_LEVEL);

// Motor do adversário: um tom mais grave, um pouco mais baixo, e some ao se afastar.
const RIVAL_PITCH = 0.92;
const RIVAL_VOLUME = 0.5;
const RIVAL_FULL_METRES = 12;
const RIVAL_SILENT_METRES = 90;

// Chave de ativação: o iPhone só libera som após um toque do usuário.
const UNLOCK_EVENTS = ['pointerup', 'touchend', 'click'] as const;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export class EngineAudio {
  readonly toggleButton: HTMLButtonElement;
  /** Linha do menu: diminuir, nível atual e aumentar. */
  readonly volumeControl = document.createElement('div');
  /** Música dos menus. Usa o mesmo volume geral do som. */
  readonly music = new LobbyMusic();
  /** Sons curtos dos menus (passar, trocar de aba, confirmar). Volume próprio. */
  readonly menuSounds = new MenuSounds();
  /** Engenheiro de rádio. Enquanto ele fala, carro e chuva baixam um pouco. */
  readonly engineer = new RaceEngineer((talking) => {
    if (this.duck && this.context) this.duck.gain.setTargetAtTime(talking ? this.engineer.duck : 1, this.context.currentTime, 0.08);
  });
  private duck: GainNode | null = null;
  private level = DEFAULT_LEVEL;

  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  /** Saída do engenheiro, por fora do volume geral. */
  private voiceBus: GainNode | null = null;
  /** Motor, pneus, vento e chuva: passam por aqui, para calar nos menus sem tocar na música. */
  private driveBus: GainNode | null = null;
  /** Menus abertos: carro e chuva calados, só a música toca. */
  private quiet = false;
  private sound: Gt3Sound | null = null;
  private rivalSound: Gt3Sound | null = null;
  private rainSound: RainSound | null = null;
  /** Motor do carro em uso (V8 do GT3 ou um dos Novatos). */
  private engine: EngineProfile = GT3_ENGINE;
  /** Está chovendo. */
  wet = false;
  private readonly gearbox = new Gearbox();
  private lastGear = 1;

  private enabled = true;
  private unlocked = false;
  private previousPosition: { x: number; z: number } | null = null;

  // Fica ativo durante toda a partida: o iOS só deixa o áudio voltar a tocar
  // dentro de um toque, então cada toque na tela retoma o contexto se ele parou.
  private readonly gestureHandler = (event: Event) => {
    // O toque no próprio botão SOM é tratado pelo clique, para não desligar o som logo após ligar.
    if (event.target instanceof Node && this.toggleButton.contains(event.target)) return;
    if (this.unlocked) this.ensureRunning();
    else this.unlock();
  };

  constructor() {
    this.toggleButton = document.createElement('button');
    this.toggleButton.type = 'button';
    this.toggleButton.className = 'sound-toggle';
    this.toggleButton.addEventListener('click', () => this.toggle());
    this.refreshButton();
    this.buildVolumeControl();

    for (const type of UNLOCK_EVENTS) {
      document.addEventListener(type, this.gestureHandler, { capture: true });
    }
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  update(delta: number, state: VehicleState, input: DrivingInput) {
    if (!this.context || !this.sound) return;
    if (this.context.state !== 'running') return;

    const speed = Math.abs(state.speedKmh);
    this.rainSound?.update(this.wet, speed);
    const drivetrain = state.drivetrain;
    const throttle = drivetrain?.throttle ?? (input.accelerate || input.reverse ? 1 : 0);
    let shift = this.gearbox.update(delta, speed, throttle);
    if (drivetrain) {
      shift = speed > 5 && drivetrain.gear > 0 && this.lastGear > 0 ? Math.sign(drivetrain.gear - this.lastGear) : 0;
      this.lastGear = drivetrain.gear;
    }
    const skid = this.measureSkid(delta, state, speed);
    this.sound.update({
      rpm: drivetrain?.rpm ?? this.gearbox.rpm,
      throttle,
      speedKmh: speed,
      // 0,5 é o limite de aderência: o pneu canta a partir dali.
      skid: drivetrain ? clamp((drivetrain.tyreSlip - 0.5) * 2.5, 0, 1) * clamp(speed / 25, 0, 1) : skid,
      shift,
    });
  }

  /**
   * Motor do adversário: só o motor, com tom diferente e volume pela distância até o jogador.
   * Passe `null` quando não houver adversário ou o jogo estiver pausado (fica mudo).
   */
  updateRival(rival: VehicleState | null, player: VehicleState) {
    if (!this.context || !this.rivalSound) return;
    if (this.context.state !== 'running') return;
    if (!rival) {
      this.rivalSound.setVolume(0);
      return;
    }

    const distance = Math.hypot(rival.position.x - player.position.x, rival.position.z - player.position.z);
    const near = clamp(1 - (distance - RIVAL_FULL_METRES) / (RIVAL_SILENT_METRES - RIVAL_FULL_METRES), 0, 1);
    this.rivalSound.setVolume(RIVAL_VOLUME * near * near);

    const drivetrain = rival.drivetrain;
    // Velocidade zero: o assobio e o vento ficam calados; só o motor e os estouros ao tirar o pé.
    this.rivalSound.update({
      rpm: drivetrain?.rpm ?? IDLE_RPM,
      throttle: drivetrain?.throttle ?? 0,
      speedKmh: 0,
      skid: 0,
      shift: 0,
    });
  }

  /** Troca o motor pelo do carro (id: gt3 ou um Novato). Refaz os sons do jogador e do adversário. */
  setCarEngine(carId: string) {
    const engine = engineFor(carId);
    if (engine === this.engine) return;
    this.engine = engine;
    if (!this.context || !this.driveBus) return;
    this.sound?.dispose();
    this.rivalSound?.dispose();
    this.sound = new Gt3Sound(this.context, this.driveBus, { engine, pitch: engine.pitch });
    this.rivalSound = new Gt3Sound(this.context, this.driveBus, { engine, pitch: RIVAL_PITCH * engine.pitch, volume: 0 });
  }

  /** Bipe curto dos avisos da pista. */
  beep(frequency: number, seconds = 0.12) {
    if (!this.context || !this.master || this.context.state !== 'running') return;
    const { currentTime } = this.context;
    const tone = this.context.createOscillator(), gain = this.context.createGain();
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0.22, currentTime);
    gain.gain.setTargetAtTime(0, currentTime + seconds, 0.02);
    tone.connect(gain).connect(this.master);
    tone.onended = () => gain.disconnect();
    tone.start();
    tone.stop(currentTime + seconds + 0.15);
  }

  setEnabled(value: boolean) {
    this.enabled = value;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(value ? gainForLevel(this.level) : 0, this.context.currentTime, 0.05);
      this.voiceBus?.gain.setTargetAtTime(value ? VOICE_GAIN : 0, this.context.currentTime, 0.05);
    }
    this.refreshButton();
  }

  /** true no menu (carro e chuva calados, só a música); false na pista e na largada. */
  setMenu(on: boolean) {
    this.quiet = on;
    this.music.setMenu(on);
    if (this.driveBus && this.context) this.driveBus.gain.setTargetAtTime(on ? 0 : 1, this.context.currentTime, 0.05);
  }

  /** Volta ao volume padrão e religa o som (Configurações > Som > Restaurar). */
  restoreDefaultVolume() {
    this.changeVolume(DEFAULT_LEVEL - this.level);
  }

  /** Sobe (1) ou desce (-1) um degrau. Mexer no volume religa o som. */
  changeVolume(step: number) {
    this.level = clamp(this.level + step, 0, 10);
    try { localStorage.setItem(VOLUME_STORAGE_KEY, String(this.level)); } catch { /* vale só nesta visita */ }
    if (this.unlocked) this.ensureRunning();
    this.setEnabled(true);
    this.refreshVolume();
  }

  private buildVolumeControl() {
    try {
      const saved = localStorage.getItem(VOLUME_STORAGE_KEY);
      if (saved !== null && Number.isFinite(Number(saved))) this.level = clamp(Math.round(Number(saved)), 0, 10);
    } catch { /* armazenamento bloqueado: usa o padrão */ }
    this.volumeControl.className = 'volume-control';
    this.volumeControl.innerHTML = `<button type="button" aria-label="Diminuir o volume">−</button>
      <output aria-live="polite"></output>
      <button type="button" aria-label="Aumentar o volume">+</button>`;
    const [down, up] = this.volumeControl.querySelectorAll('button');
    down.addEventListener('click', () => this.changeVolume(-1));
    up.addEventListener('click', () => this.changeVolume(1));
    this.refreshVolume();
  }

  private refreshVolume() {
    this.volumeControl.querySelector('output')!.textContent = `${this.level * 10}%`;
  }

  toggle() {
    // Primeiro toque: só liga o som, sem alternar.
    if (!this.unlocked) {
      this.unlock();
      this.setEnabled(true);
      return;
    }
    this.ensureRunning();
    this.setEnabled(!this.enabled);
  }

  dispose() {
    for (const type of UNLOCK_EVENTS) document.removeEventListener(type, this.gestureHandler, { capture: true });
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.sound?.dispose();
    this.rivalSound?.dispose();
    this.rainSound?.dispose();
    void this.context?.close();
    this.toggleButton.remove();
  }

  // Ao sair do jogo, suspende o som; ao voltar, espera o próximo toque para retomar.
  private readonly onVisibility = () => {
    if (!this.context) return;
    if (document.visibilityState === 'hidden') void this.context.suspend();
  };

  private ensureRunning() {
    if (this.context && this.context.state !== 'running') void this.context.resume();
  }

  private unlock() {
    if (this.unlocked) return;
    const AudioContextClass = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    // Safari (iOS 16.4+): 'playback' toca mesmo com a chave de silêncio ligada.
    const audioSession = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (audioSession) audioSession.type = 'ambient'; // mistura com Spotify e outras músicas

    this.context = new AudioContextClass();
    this.unlocked = true;
    void this.context.resume();
    const master = this.context.createGain();
    master.gain.value = this.enabled ? gainForLevel(this.level) : 0;
    master.connect(this.context.destination);
    this.master = master;
    const driveBus = this.context.createGain();
    driveBus.gain.value = this.quiet ? 0 : 1;
    const duck = this.context.createGain();
    driveBus.connect(duck).connect(master);
    this.duck = duck;
    this.driveBus = driveBus;
    this.music.attach(this.context, master);
    this.menuSounds.attach(this.context, master);
    const voiceBus = this.context.createGain();
    voiceBus.gain.value = this.enabled ? VOICE_GAIN : 0;
    voiceBus.connect(this.context.destination);
    this.voiceBus = voiceBus;
    this.engineer.attach(this.context, voiceBus);
    this.sound = new Gt3Sound(this.context, driveBus, { engine: this.engine, pitch: this.engine.pitch });
    this.rivalSound = new Gt3Sound(this.context, driveBus, { engine: this.engine, pitch: RIVAL_PITCH * this.engine.pitch, volume: 0 });
    this.rainSound = new RainSound(this.context, driveBus);
    this.refreshButton();
  }

  /** Derrapagem estimada pela velocidade lateral: 0 a 1. */
  private measureSkid(delta: number, state: VehicleState, speed: number) {
    const x = state.position.x;
    const z = state.position.z;
    const previous = this.previousPosition;
    this.previousPosition = { x, z };
    if (!previous || delta < 0.001 || delta > 0.2) return 0;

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
    if (lateral > 60) return 0;
    return clamp((lateral - 1.2) / 4, 0, 1) * clamp(speed / 25, 0, 1);
  }

  private refreshButton() {
    if (!this.unlocked) {
      switchWords(this.toggleButton, ['LIGADO', 'DESLIGADO'], false);
      this.toggleButton.setAttribute('aria-label', 'Ativar som do jogo');
      return;
    }
    switchWords(this.toggleButton, ['LIGADO', 'DESLIGADO'], this.enabled);
    this.toggleButton.setAttribute('aria-label', this.enabled ? 'Desligar som' : 'Ligar som');
  }
}
