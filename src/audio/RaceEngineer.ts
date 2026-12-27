import VOICE_URL from './engineer/voice.bin?url';
import INDEX from './engineer/voice.json';

// O engenheiro de rádio. As falas são gravadas (voz Joel, ElevenLabs) e já vêm com o filtro de
// rádio: voice.bin é um MP3 atrás do outro, e voice.json diz onde cada um começa. Os arquivos são
// gerados fora do jogo (audio/engenheiro/fonte, na pasta do projeto).
// Ele só começa uma fala em reta, sem o jogador frear, e a primeira é na Reta Oposta da volta 1.

const CLIPS = INDEX as unknown as Record<string, [start: number, length: number]>;

/** Trechos onde ele pode começar a falar, em metros desde a linha: Reta Oposta e reta dos boxes. */
const ZONES: ReadonlyArray<[from: number, to: number]> = [[780, 1000], [3725, 4050]];
/** Descanso entre o fim de uma fala e o começo da próxima, em segundos. */
const PAUSE = 14;
/** O mesmo aviso de carro perto não se repete antes disto, em segundos. */
const NEAR_AGAIN = 75;
/** Abaixo disto o carro está rodando ou saindo do lugar: não é hora. */
const MIN_KMH = 90;
/** Uma ultrapassagem (ou posição perdida) só é novidade depois deste tempo sem outra, em segundos. */
const PLACE_QUIET = 30;

// Volume da voz, de 0 a 10. O nível 8 (padrão) já é mais alto que o da 0.78.0, que soava longe.
const VOLUME_KEY = 'racing-lab-engineer-volume';
const DEFAULT_LEVEL = 8;
const gainForLevel = (level: number) => (level / DEFAULT_LEVEL) ** 2 * 2.2;
/** O limitador recebe o sinal dividido por isto: a curva só cobre de -1 a 1. */
const HEADROOM = 4;

/** Deixa passar até 0,6 e arredonda o resto: a voz sobe sem estourar. */
function softLimit() {
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const value = (i / 1024 - 1) * HEADROOM;
    const loud = Math.abs(value);
    curve[i] = loud <= 0.6 ? value : Math.sign(value) * (0.6 + 0.38 * Math.tanh((loud - 0.6) / 0.38));
  }
  return curve;
}

/** Resposta de um espaço pequeno: ruído que some em um quinto de segundo. */
function echo(context: AudioContext) {
  const length = Math.round(context.sampleRate * 0.2);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  return buffer;
}

export interface EngineerState {
  /** Volta em andamento; 0 antes de cruzar a linha. */
  lap: number;
  /** Voltas da corrida; 0 é treino livre. */
  laps: number;
  lastLapMs: number | null;
  /** A última volta teve flashback: o tempo dela não vale. */
  rewound: boolean;
  /** Metros andados desde a linha de largada (negativo no grid). */
  meters: number;
  trackLength: number;
  /** `null` quando corre sozinho. */
  place: number | null;
  /** Segundos para o carro da frente e para o de trás. */
  ahead: number | null;
  behind: number | null;
  speedKmh: number;
  braking: boolean;
  finished: boolean;
}

export class RaceEngineer {
  /** Linha do menu: diminuir, nível atual e aumentar. */
  readonly volumeControl = document.createElement('div');
  private level = DEFAULT_LEVEL;
  /** Fala de amostra ao mexer no volume (a corrida está parada nessa hora). */
  private sample: AudioBufferSourceNode | null = null;
  private sampleRequest = 0;
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private on = true;
  private data: Promise<ArrayBuffer> | null = null;
  private readonly decoded = new Map<string, Promise<AudioBuffer>>();
  private sources: AudioScheduledSourceNode[] = [];
  /** Muda a cada `silence`, para uma fala que ainda estava carregando não começar depois. */
  private generation = 0;
  private speaking = false;

  private clock = 0;
  private quietUntil = 0;
  private greeted = false;
  private finished = false;
  private lastCallSaid = false;
  private zone = -1;
  private zoneDone = false;
  private reportedPlace: number | null = null;
  private seenPlace: number | null = null;
  /** Quando foi a última posição ganha e a última perdida. */
  private gainedAt = 0;
  private lostAt = 0;
  /** A posição mudou de um jeito que vale falar. */
  private placeNews = false;
  private lap = 0;
  private sessionBest: number | null = null;
  private previousLap: number | null = null;
  /** O que dizer sobre a última volta completada, até haver uma reta. */
  private lapNews: string[] | null = null;
  private nearAt = -Infinity;
  private turn = 0;

  /** `talking` avisa quando ele começa e para, para o motor baixar um pouco. */
  constructor(private readonly talking: (on: boolean) => void) {
    try {
      const saved = localStorage.getItem(VOLUME_KEY);
      if (saved !== null && Number.isFinite(Number(saved))) this.level = Math.min(10, Math.max(0, Math.round(Number(saved))));
    } catch { /* armazenamento bloqueado: usa o padrão */ }
    this.volumeControl.className = 'volume-control';
    this.volumeControl.innerHTML = `<button type="button" aria-label="Diminuir o volume do engenheiro">−</button>
      <output aria-live="polite"></output>
      <button type="button" aria-label="Aumentar o volume do engenheiro">+</button>`;
    const [down, up] = this.volumeControl.querySelectorAll('button');
    down.addEventListener('click', () => this.changeLevel(-1));
    up.addEventListener('click', () => this.changeLevel(1));
    this.refreshLevel();
  }

  attach(context: AudioContext, destination: AudioNode) {
    this.context = context;
    this.output = context.createGain();
    this.output.gain.value = gainForLevel(this.level) / HEADROOM;
    // Menos grave embolado e mais clareza, para a voz soar perto e nítida.
    const body = context.createBiquadFilter(), presence = context.createBiquadFilter(), limiter = context.createWaveShaper();
    body.type = presence.type = 'peaking';
    body.frequency.value = 450;
    body.gain.value = -2;
    presence.frequency.value = 2800;
    presence.gain.value = 4;
    limiter.curve = softLimit();
    this.output.connect(body).connect(presence).connect(limiter).connect(destination);
    // Um eco curto e discreto, de capacete: a voz ressoa sem perder a clareza.
    const room = context.createConvolver(), wet = context.createGain();
    room.buffer = echo(context);
    wet.gain.value = 0.07;
    limiter.connect(room).connect(wet).connect(destination);
  }

  setOn(on: boolean) {
    this.on = on;
    if (!on) {
      this.silence();
      this.stopSample();
    }
  }

  /** De volta ao grid. */
  reset() {
    this.silence();
    this.stopSample();
    this.clock = this.quietUntil = 0;
    this.greeted = this.finished = this.lastCallSaid = this.zoneDone = false;
    this.zone = -1;
    this.reportedPlace = this.seenPlace = this.sessionBest = this.previousLap = this.lapNews = null;
    this.gainedAt = this.lostAt = 0;
    this.placeNews = false;
    this.lap = 0;
    this.nearAt = -Infinity;
    // As falas são baixadas já no grid, para a primeira não atrasar e cair em uma curva.
    if (this.on) this.fetchData().catch(() => {});
  }

  /** Cala na hora (pausa, flashback, menu). */
  silence() {
    this.generation++;
    for (const source of this.sources) {
      source.onended = null;
      try { source.stop(); } catch { /* ainda não tinha começado */ }
    }
    this.sources = [];
    if (this.speaking) this.talking(false);
    this.speaking = false;
  }

  /** Chame a cada quadro com a corrida andando. */
  update(delta: number, state: EngineerState) {
    if (!this.on) return;
    this.clock += delta;
    this.followLaps(state);
    this.followPlace(state.place);

    if (state.finished) {
      if (!this.finished && this.greeted) this.say(this.finish(state.place));
      this.finished = true;
      return;
    }

    const at = ((state.meters % state.trackLength) + state.trackLength) % state.trackLength;
    const zone = state.meters > 0 ? ZONES.findIndex(([from, to]) => at >= from && at <= to) : -1;
    if (zone !== this.zone) {
      this.zone = zone;
      this.zoneDone = false;
    }
    if (zone < 0 || this.zoneDone || this.speaking || this.clock < this.quietUntil) return;
    if (state.braking || state.speedKmh < MIN_KMH) return;
    // A primeira fala é sempre na Reta Oposta.
    if (!this.greeted && zone !== 0) return;
    const message = this.choose(state);
    if (!message) return;
    this.zoneDone = true;
    this.say(message);
  }

  private followLaps({ lap, lastLapMs, rewound }: EngineerState) {
    if (lap === this.lap) return;
    const completed = lap > this.lap && this.lap > 0;
    this.lap = lap;
    if (!completed || lastLapMs === null || rewound) return;
    const before = this.previousLap, best = this.sessionBest;
    this.previousLap = lastLapMs;
    this.sessionBest = Math.min(lastLapMs, best ?? Infinity);
    if (best !== null && lastLapMs < best) this.lapNews = [this.pick('best', 2)];
    else if (before !== null && lastLapMs - before >= 300) this.lapNews = [lost(lastLapMs - before)];
    else {
      const tenths = Math.round(lastLapMs / 100);
      this.lapNews = [`t${Math.floor(tenths / 10)}`, `tenth${tenths % 10}`];
    }
  }

  /**
   * Ganhar ou perder uma posição atrás da outra não é assunto: só a primeira depois de um tempo
   * sem nenhuma. A liderança, ganha ou perdida, sempre é.
   */
  private followPlace(place: number | null) {
    const before = this.seenPlace;
    this.seenPlace = place;
    if (place === null || before === null || place === before) return;
    const gained = place < before;
    const since = this.clock - (gained ? this.gainedAt : this.lostAt);
    if (gained) this.gainedAt = this.clock;
    else this.lostAt = this.clock;
    if (since >= PLACE_QUIET || place === 1 || before === 1) this.placeNews = true;
  }

  private choose({ lap, laps, place, ahead, behind }: EngineerState): string[] | null {
    if (!this.greeted) {
      this.greeted = true;
      this.reportedPlace = place;
      this.placeNews = false;
      return [this.pick('radio', 3)];
    }
    if (laps > 1 && lap >= laps && !this.lastCallSaid) {
      this.lastCallSaid = true;
      this.lapNews = null;
      return [this.pick('last', 2)];
    }
    // Posições trocadas sem importância não são ditas, mas passam a ser a referência.
    const reported = this.reportedPlace, news = this.placeNews;
    this.reportedPlace = place;
    this.placeNews = false;
    if (news && place !== null && reported !== null && place !== reported) {
      const key = `${place < reported ? 'gain' : 'lost'}${place}`;
      if (key in CLIPS) return [key];
    }
    if (this.lapNews) {
      const news = this.lapNews;
      this.lapNews = null;
      if (news.every((key) => key in CLIPS)) return news;
    }
    if (this.clock - this.nearAt < NEAR_AGAIN) return null;
    const near = behind !== null && behind < 0.6 ? this.pick('behind', 3)
      : ahead !== null && ahead >= 0.25 && ahead < 0.95 ? `ahead${Math.min(9, Math.max(3, Math.round(ahead * 10)))}` : null;
    if (!near || !(near in CLIPS)) return null;
    this.nearAt = this.clock;
    return [near];
  }

  private finish(place: number | null) {
    return [place === 1 ? this.pick('win', 2) : place !== null && `finish${place}` in CLIPS ? `finish${place}` : 'flag'];
  }

  private changeLevel(step: number) {
    this.level = Math.min(10, Math.max(0, this.level + step));
    try { localStorage.setItem(VOLUME_KEY, String(this.level)); } catch { /* vale só nesta visita */ }
    if (this.output && this.context) {
      this.output.gain.setTargetAtTime(gainForLevel(this.level) / HEADROOM, this.context.currentTime, 0.02);
    }
    this.refreshLevel();
    this.playSample();
  }

  private refreshLevel() {
    this.volumeControl.querySelector('output')!.textContent = `${this.level * 10}%`;
  }

  private playSample() {
    this.stopSample();
    const context = this.context, output = this.output;
    if (!this.on || !context || !output || this.speaking) return;
    const request = this.sampleRequest;
    this.load(context, 'radio1').then((buffer) => {
      if (request !== this.sampleRequest) return;
      this.sample = context.createBufferSource();
      this.sample.buffer = buffer;
      this.sample.connect(output);
      this.sample.start();
    }).catch(() => {});
  }

  private stopSample() {
    this.sampleRequest++;
    try { this.sample?.stop(); } catch { /* já tinha parado */ }
    this.sample = null;
  }

  /** Alterna entre as variações de uma fala. */
  private pick(name: string, count: number) {
    return `${name}${this.turn++ % count}`;
  }

  private fetchData() {
    this.data ??= fetch(VOICE_URL).then((response) => {
      if (!response.ok) throw new Error(`Engenheiro: HTTP ${response.status}`);
      return response.arrayBuffer();
    });
    this.data.catch(() => { this.data = null; });
    return this.data;
  }

  private load(context: AudioContext, key: string) {
    let buffer = this.decoded.get(key);
    if (!buffer) {
      const [start, length] = CLIPS[key];
      // decodeAudioData toma o trecho para si, por isso cada fala vai em uma cópia.
      buffer = this.fetchData().then((data) => context.decodeAudioData(data.slice(start, start + length)));
      buffer.catch(() => { this.decoded.delete(key); });
      this.decoded.set(key, buffer);
    }
    return buffer;
  }

  private say(keys: string[]) {
    const context = this.context, output = this.output;
    this.silence();
    if (!context || !output || context.state !== 'running' || !keys.every((key) => key in CLIPS)) return;
    const generation = this.generation;
    this.speaking = true;
    Promise.all(keys.map((key) => this.load(context, key))).then((buffers) => {
      if (generation !== this.generation) return;
      this.talking(true);
      const start = context.currentTime + 0.05;
      this.beep(context, output, start, 1500);
      let time = start + 0.14;
      for (const buffer of buffers) {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(output);
        source.start(time);
        this.sources.push(source);
        time += buffer.duration + 0.02;
      }
      this.hiss(context, output, start, time + 0.05);
      const end = this.beep(context, output, time + 0.05, 1000);
      end.onended = () => {
        this.sources = [];
        this.speaking = false;
        this.quietUntil = this.clock + PAUSE;
        this.talking(false);
      };
    }).catch(() => { if (generation === this.generation) this.speaking = false; });
  }

  private beep(context: AudioContext, output: AudioNode, at: number, frequency: number) {
    const tone = context.createOscillator(), gain = context.createGain();
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.08, at + 0.015);
    gain.gain.linearRampToValueAtTime(0, at + 0.08);
    tone.connect(gain).connect(output);
    tone.start(at);
    tone.stop(at + 0.09);
    this.sources.push(tone);
    return tone;
  }

  /** O chiado do rádio aberto. */
  private hiss(context: AudioContext, output: AudioNode, from: number, to: number) {
    const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource(), band = context.createBiquadFilter(), gain = context.createGain();
    source.buffer = noise;
    source.loop = true;
    band.type = 'bandpass';
    band.frequency.value = 1800;
    band.Q.value = 0.6;
    gain.gain.value = 0.005;
    source.connect(band).connect(gain).connect(output);
    source.start(from);
    source.stop(to);
    this.sources.push(source);
  }
}

/** "Perdemos três décimos", conforme quanto a volta ficou mais lenta. */
function lost(ms: number) {
  const tenths = Math.round(ms / 100);
  return tenths >= 10 ? 'slower10' : `slower${Math.max(3, tenths)}`;
}
