// Sons curtos dos menus: passar por um botão (mouse ou controle), trocar de aba ou seção e
// confirmar uma ação. São três sons sintetizados, sem arquivo. Têm volume próprio, no menu
// de Som, e seguem a chave SOM (pelo canal geral do áudio). No iPhone só tocam no toque:
// lá não há mouse, então o passar do dedo não conta.

const VOLUME_KEY = 'racing-lab-menu-sound-volume';
const DEFAULT_LEVEL = 6;
const gainForLevel = (level: number) => (level / 10) ** 2;

/** Um tom do som: frequência, quando começa (s), duração (s), forma da onda e volume de pico. */
interface Tone { hz: number; at: number; length: number; wave: OscillatorType; peak: number }

const SOUNDS = {
  move: [{ hz: 1480, at: 0, length: 0.045, wave: 'sine', peak: 0.3 }],
  tab: [
    { hz: 880, at: 0, length: 0.05, wave: 'triangle', peak: 0.25 },
    { hz: 1320, at: 0.045, length: 0.06, wave: 'triangle', peak: 0.25 },
  ],
  confirm: [
    { hz: 988, at: 0, length: 0.08, wave: 'sine', peak: 0.3 },
    { hz: 1480, at: 0.07, length: 0.12, wave: 'sine', peak: 0.3 },
  ],
} satisfies Record<string, Tone[]>;

type Sound = keyof typeof SOUNDS;

const INTERACTIVE = 'button, summary, input';
/** Trocam de aba ou de seção: têm o som de aba, não o de confirmar. */
const TAB = '[data-do="tab"], .settings-category';
/** Setas que andam entre carros e modos: som de passar. */
const STEP = '.is-left, .is-right';

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export class MenuSounds {
  /** Linha do menu: diminuir, nível atual e aumentar. */
  readonly volumeControl = document.createElement('div');
  private level = DEFAULT_LEVEL;
  private context: AudioContext | null = null;
  private bus: GainNode | null = null;
  private lastHover: Element | null = null;

  constructor() {
    try {
      const saved = localStorage.getItem(VOLUME_KEY);
      if (saved !== null && Number.isFinite(Number(saved))) this.level = clamp(Math.round(Number(saved)), 0, 10);
    } catch { /* armazenamento bloqueado: usa o padrão */ }

    this.volumeControl.className = 'volume-control';
    this.volumeControl.innerHTML = `<button type="button" aria-label="Diminuir o volume dos menus">−</button>
      <output aria-live="polite"></output>
      <button type="button" aria-label="Aumentar o volume dos menus">+</button>`;
    const [down, up] = this.volumeControl.querySelectorAll('button');
    down.addEventListener('click', () => this.changeLevel(-1));
    up.addEventListener('click', () => this.changeLevel(1));
    this.refreshLevel();
  }

  /** Liga os sons ao contexto de áudio do jogo (quando o som é liberado pelo primeiro toque). */
  attach(context: AudioContext, destination: AudioNode) {
    this.context = context;
    const bus = context.createGain();
    bus.gain.value = gainForLevel(this.level);
    bus.connect(destination);
    this.bus = bus;
  }

  /** Passar para outra opção (mouse ou controle). */
  move() { this.play('move'); }

  /** Trocar de aba ou de seção. */
  tab() { this.play('tab'); }

  /** Confirmar uma ação. */
  confirm() { this.play('confirm'); }

  /**
   * Liga os sons aos menus. `scope` diz qual tela está aberta (ou `null` fora dos menus);
   * fora dela, nada toca.
   */
  listen(scope: () => HTMLElement | null) {
    // Mouse passando por cima: só o mouse, para não tocar a cada toque no iPhone.
    document.addEventListener('pointerover', (event) => {
      if (event.pointerType !== 'mouse') return;
      const root = scope();
      const target = event.target instanceof Element ? event.target.closest(INTERACTIVE) : null;
      if (!root || !target || !root.contains(target)) { this.lastHover = null; return; }
      if (target === this.lastHover) return;
      this.lastHover = target;
      this.move();
    }, { capture: true });

    // Toque ou clique num botão (também o A/✕ do controle, que chama click()).
    document.addEventListener('click', (event) => {
      const root = scope();
      if (!root || !(event.target instanceof Element) || !root.contains(event.target)) return;
      const target = event.target.closest(INTERACTIVE);
      if (!target) return;
      if (target.closest(TAB)) this.tab();
      else if (target.matches(STEP)) this.move();
      else this.confirm();
    }, { capture: true });
  }

  private play(sound: Sound) {
    if (!this.context || !this.bus || this.context.state !== 'running') return;
    const start = this.context.currentTime;
    for (const tone of SOUNDS[sound] as Tone[]) {
      const at = start + tone.at;
      const osc = this.context.createOscillator();
      const env = this.context.createGain();
      osc.type = tone.wave;
      osc.frequency.value = tone.hz;
      env.gain.setValueAtTime(0, at);
      env.gain.linearRampToValueAtTime(tone.peak, at + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, at + tone.length);
      osc.connect(env).connect(this.bus);
      osc.start(at);
      osc.stop(at + tone.length + 0.02);
      osc.onended = () => { osc.disconnect(); env.disconnect(); };
    }
  }

  /** Volta ao volume padrão (Configurações > Som > Restaurar). */
  restoreDefault() {
    if (this.level !== DEFAULT_LEVEL) this.changeLevel(DEFAULT_LEVEL - this.level);
  }

  private changeLevel(step: number) {
    this.level = clamp(this.level + step, 0, 10);
    try { localStorage.setItem(VOLUME_KEY, String(this.level)); } catch { /* vale só nesta visita */ }
    if (this.bus && this.context) this.bus.gain.setTargetAtTime(gainForLevel(this.level), this.context.currentTime, 0.02);
    this.refreshLevel();
  }

  private refreshLevel() {
    this.volumeControl.querySelector('output')!.textContent = `${this.level * 10}%`;
  }
}
