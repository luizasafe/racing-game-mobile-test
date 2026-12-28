import './LobbyMusic.css';

// Música dos menus (lobby): toca em loop na tela inicial e nas telas de configuração,
// some aos poucos quando a largada começa e volta ao menu. Fica dentro do volume geral
// do som (SOM OFF a silencia). O arquivo só é baixado na primeira vez que for tocar.

const TRACK_URL = `${import.meta.env.BASE_URL}audio/lobby-carefree-vibes.mp3`;
const LEVEL_KEY = 'racing-lab-music-volume';
const DEFAULT_LEVEL = 5;
const FADE_IN_S = 1.5;
const FADE_OUT_S = 1.2;
const gainForLevel = (level: number) => (level / 10) ** 2 * 0.8;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export class LobbyMusic {
  /** Linha do menu: diminuir, nível atual e aumentar. */
  readonly volumeControl = document.createElement('div');
  /** Crédito obrigatório da música (licença Uppbeat). */
  readonly credit = document.createElement('p');
  private level = DEFAULT_LEVEL;
  private on = true;
  /** O menu quer música agora (menu inicial, não corrida). */
  private wanted = false;

  private context: AudioContext | null = null;
  private destination: AudioNode | null = null;
  private buffer: Promise<AudioBuffer> | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;

  constructor() {
    try {
      const saved = localStorage.getItem(LEVEL_KEY);
      if (saved !== null && Number.isFinite(Number(saved))) this.level = clamp(Math.round(Number(saved)), 0, 10);
    } catch { /* armazenamento bloqueado: usa o padrão */ }

    this.volumeControl.className = 'volume-control';
    this.volumeControl.innerHTML = `<button type="button" aria-label="Diminuir o volume da música">−</button>
      <output aria-live="polite"></output>
      <button type="button" aria-label="Aumentar o volume da música">+</button>`;
    const [down, up] = this.volumeControl.querySelectorAll('button');
    down.addEventListener('click', () => this.changeLevel(-1));
    up.addEventListener('click', () => this.changeLevel(1));
    this.refreshLevel();

    this.credit.className = 'music-credit';
    this.credit.textContent = "Music: 'Carefree Vibes' by MVMT Music on #Uppbeat https://uppbeat.io/c/mvmt-music — License code: U7TSQUMC2YDYJ2QG";
  }

  /** Liga a música ao contexto de áudio do jogo (quando o som é liberado pelo primeiro toque). */
  attach(context: AudioContext, destination: AudioNode) {
    this.context = context;
    this.destination = destination;
    this.refresh();
  }

  /** true no menu inicial, false ao largar. */
  setMenu(playing: boolean) {
    this.wanted = playing;
    this.refresh();
  }

  /** Chave da configuração: liga ou desliga só a música. */
  setOn(on: boolean) {
    this.on = on;
    this.refresh();
  }

  /** Volta ao volume padrão (Configurações > Som > Restaurar). */
  restoreDefault() {
    if (this.level !== DEFAULT_LEVEL) this.changeLevel(DEFAULT_LEVEL - this.level);
  }

  private changeLevel(step: number) {
    this.level = clamp(this.level + step, 0, 10);
    try { localStorage.setItem(LEVEL_KEY, String(this.level)); } catch { /* vale só nesta visita */ }
    this.refreshLevel();
    if (this.gain && this.context) this.gain.gain.setTargetAtTime(gainForLevel(this.level), this.context.currentTime, 0.05);
  }

  private refreshLevel() {
    this.volumeControl.querySelector('output')!.textContent = `${this.level * 10}%`;
  }

  private refresh() {
    if (!this.context || !this.destination) return;
    if (this.wanted && this.on) this.start().catch(() => { /* sem música: o jogo segue */ });
    else this.fadeOut();
  }

  private async start() {
    if (this.source || !this.context || !this.destination) return;
    const context = this.context;
    const buffer = await this.load(context);
    // Enquanto baixava, o menu pode ter mudado: só toca se ainda for para tocar.
    if (!(this.wanted && this.on) || this.source || this.context !== context || !this.destination) return;

    const gain = context.createGain();
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(gainForLevel(this.level), context.currentTime + FADE_IN_S);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain).connect(this.destination);
    source.start();
    this.source = source;
    this.gain = gain;
  }

  private fadeOut() {
    if (!this.source || !this.gain || !this.context) return;
    const context = this.context;
    const source = this.source;
    const gain = this.gain;
    this.source = null;
    this.gain = null;
    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setValueAtTime(gain.gain.value, context.currentTime);
    gain.gain.linearRampToValueAtTime(0, context.currentTime + FADE_OUT_S);
    source.stop(context.currentTime + FADE_OUT_S + 0.05);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
  }

  private load(context: AudioContext): Promise<AudioBuffer> {
    if (!this.buffer) {
      this.buffer = fetch(TRACK_URL)
        .then((response) => {
          if (!response.ok) throw new Error(`Música: HTTP ${response.status}`);
          return response.arrayBuffer();
        })
        .then((data) => context.decodeAudioData(data))
        .catch((error) => {
          this.buffer = null;
          throw error;
        });
    }
    return this.buffer;
  }
}
