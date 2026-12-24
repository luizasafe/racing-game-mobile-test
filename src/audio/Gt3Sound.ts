// Mixagem do carro no Web Audio: motor, escapamento, transmissão, vento e pneus.

import { type EngineProfile, GT3_ENGINE, LOOP_SAMPLE_RATE, RPM_ANCHORS, renderEngineLoop } from './engineSynth';
import { IDLE_RPM, REDLINE_RPM } from './gearbox';

export interface SoundFrame {
  rpm: number;
  throttle: number;
  speedKmh: number;
  /** 0 = pneus agarrados, 1 = derrapando. */
  skid: number;
  /** +1 subiu marcha, -1 reduziu, 0 nada. */
  shift: number;
}

interface Voice { load: boolean; anchor: number; source: AudioBufferSourceNode; gain: GainNode }

export interface Gt3SoundOptions {
  /** Multiplica a afinação do motor: abaixo de 1, o som fica mais grave. */
  pitch?: number;
  /** Volume inicial da mixagem toda (0 a 1). */
  volume?: number;
  /** Motor do carro (padrão: o V8 do GT3). */
  engine?: EngineProfile;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// Os laços do motor são sempre iguais: renderiza uma vez e reaproveita (o segundo carro não repete o trabalho).
const loopCache = new Map<string, ReturnType<typeof renderEngineLoop>>();
function engineLoop(anchor: number, load: boolean, engine: EngineProfile) {
  const key = `${engine.id}-${anchor}-${load}`;
  let data = loopCache.get(key);
  if (!data) {
    data = renderEngineLoop(anchor, load, engine);
    loopCache.set(key, data);
  }
  return data;
}

export class Gt3Sound {
  private readonly context: BaseAudioContext;
  private readonly voices: Voice[] = [];
  private readonly pitch: number;
  private readonly mix: GainNode;
  private readonly engineBus: GainNode;
  private readonly fxBus: GainNode;
  private readonly whine: OscillatorNode;
  private readonly whineGain: GainNode;
  private readonly windGain: GainNode;
  private readonly squealFilter: BiquadFilterNode;
  private readonly squealGain: GainNode;
  private readonly turbo: OscillatorNode | null = null;
  private readonly turboGain: GainNode | null = null;
  private readonly noise: AudioBuffer;
  private readonly sources: AudioScheduledSourceNode[] = [];
  private throttle = 0;
  private shiftUntil = 0;
  private blipUntil = 0;

  constructor(context: BaseAudioContext, destination: AudioNode, options: Gt3SoundOptions = {}) {
    this.context = context;
    this.pitch = options.pitch ?? 1;

    // Compressor: deixa o som cheio no alto-falante pequeno sem estourar.
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.12;
    compressor.connect(destination);

    // Volume da mixagem toda: o adversário usa para ficar mais baixo conforme se afasta.
    this.mix = this.gain(options.volume ?? 1, compressor);
    this.engineBus = this.gain(1, this.mix);
    this.fxBus = this.gain(1, this.mix);

    const engine = options.engine ?? GT3_ENGINE;
    for (const load of [false, true]) {
      for (const anchor of RPM_ANCHORS) {
        const data = engineLoop(anchor, load, engine);
        const buffer = context.createBuffer(1, data.length, LOOP_SAMPLE_RATE);
        buffer.getChannelData(0).set(data);
        const gain = this.gain(0, this.engineBus);
        const source = this.loop(buffer, gain);
        this.voices.push({ load, anchor, source, gain });
      }
    }

    this.noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Assobio das engrenagens retas do câmbio de corrida.
    this.whineGain = this.gain(0, compressor);
    this.whine = context.createOscillator();
    this.whine.type = 'triangle';
    this.whine.connect(this.whineGain);
    this.whine.start();
    this.sources.push(this.whine);

    this.windGain = this.gain(0, compressor);
    this.loop(this.noise, this.filter('lowpass', 650, 0.5, this.windGain));

    this.squealGain = this.gain(0, compressor);
    this.squealFilter = this.filter('bandpass', 1700, 7, this.squealGain);
    this.loop(this.noise, this.squealFilter);

    // Turbo (Faísca): assobio que sobe com o giro, só quando o motor tem turbo.
    if (engine.turbo) {
      this.turboGain = this.gain(0, compressor);
      this.turbo = context.createOscillator();
      this.turbo.type = 'sine';
      this.turbo.connect(this.turboGain);
      this.turbo.start();
      this.sources.push(this.turbo);
    }
  }

  update(frame: SoundFrame) {
    const now = this.context.currentTime;
    const rpm = clamp(frame.rpm, IDLE_RPM * 0.85, REDLINE_RPM);
    const rpmNorm = clamp((rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM), 0, 1);

    if (frame.shift > 0) {
      // Subida: corte de ignição curtíssimo e o estouro seco no escapamento.
      this.shiftUntil = now + 0.07;
      this.burst(now + 0.06, 150, 1.1, 0.55, 0.09);
    } else if (frame.shift < 0) {
      // Redução: o motor dá uma acelerada sozinho e pipoca.
      this.blipUntil = now + 0.16;
      this.burst(now + 0.17, 420, 1.5, 0.3, 0.05);
    }
    // Tirar o pé em giro alto: estouros no escapamento.
    if (this.throttle > 0.5 && frame.throttle < 0.5 && rpm > 4500) {
      for (let i = 0, t = now + 0.08; i < 5; i++) {
        t += 0.05 + Math.random() * 0.12;
        this.burst(t, 250 + Math.random() * 900, 1.4, 0.16 + Math.random() * 0.25, 0.035);
      }
    }
    this.throttle = frame.throttle;

    const load = now < this.blipUntil ? 1 : frame.throttle;
    // Cruza os dois laços de rotação mais próximos.
    let upper = RPM_ANCHORS.findIndex((anchor) => anchor >= rpm);
    if (upper < 0) upper = RPM_ANCHORS.length - 1;
    const lower = Math.max(0, upper - 1);
    const mix = upper === lower ? 1
      : clamp(Math.log(rpm / RPM_ANCHORS[lower]) / Math.log(RPM_ANCHORS[upper] / RPM_ANCHORS[lower]), 0, 1);
    for (const voice of this.voices) {
      const index = RPM_ANCHORS.indexOf(voice.anchor);
      const near = index === upper ? Math.sin((mix * Math.PI) / 2)
        : index === lower ? Math.cos((mix * Math.PI) / 2) : 0;
      const pedal = voice.load ? Math.sin((load * Math.PI) / 2) : Math.cos((load * Math.PI) / 2);
      voice.source.playbackRate.setTargetAtTime((rpm / voice.anchor) * this.pitch, now, 0.015);
      voice.gain.gain.setTargetAtTime(near * pedal, now, 0.025);
    }

    let level = 0.42 + rpmNorm * 0.4 + load * 0.3;
    if (now < this.shiftUntil) level *= 0.2;
    // Limitador de giro: o motor "gagueja".
    else if (rpm >= REDLINE_RPM - 40 && load > 0.5 && Math.floor(now * 22) % 2) level *= 0.5;
    this.engineBus.gain.setTargetAtTime(level, now, 0.012);

    const speed = Math.abs(frame.speedKmh);
    this.whine.frequency.setTargetAtTime(120 + speed * 13, now, 0.03);
    this.whineGain.gain.setTargetAtTime(clamp(speed / 60, 0, 1) * (0.012 + load * 0.014), now, 0.05);
    this.windGain.gain.setTargetAtTime(Math.pow(clamp(speed / 180, 0, 1), 2) * 0.3, now, 0.1);
    this.squealGain.gain.setTargetAtTime(frame.skid * 0.22, now, 0.08);
    this.squealFilter.frequency.setTargetAtTime(1500 + frame.skid * 700, now, 0.1);
    if (this.turbo && this.turboGain) {
      this.turbo.frequency.setTargetAtTime(1400 + rpmNorm * 2600, now, 0.05);
      this.turboGain.gain.setTargetAtTime(rpmNorm * rpmNorm * (0.004 + load * 0.02), now, 0.05);
    }
  }

  /** Volume de toda a mixagem, de 0 a 1 (com suavização para não estalar). */
  setVolume(value: number) {
    this.mix.gain.setTargetAtTime(value, this.context.currentTime, 0.08);
  }

  dispose() {
    for (const source of this.sources) source.stop();
    // Tira a mixagem do compressor: o som para de chegar ao alto-falante.
    this.mix.disconnect();
  }

  /** Estalo curto de ruído filtrado (trocas de marcha e escapamento). */
  private burst(time: number, hz: number, q: number, peak: number, seconds: number) {
    const gain = this.gain(0, this.fxBus);
    const filter = this.filter('bandpass', hz, q, gain);
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.connect(filter);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(peak * 2.5, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + seconds);
    source.start(time, Math.random() * 1.5);
    source.stop(time + seconds + 0.01);
    source.onended = () => gain.disconnect();
  }

  private gain(value: number, output: AudioNode) {
    const node = this.context.createGain();
    node.gain.value = value;
    node.connect(output);
    return node;
  }

  private filter(type: BiquadFilterType, hz: number, q: number, output: AudioNode) {
    const node = this.context.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    node.connect(output);
    return node;
  }

  private loop(buffer: AudioBuffer, output: AudioNode) {
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(output);
    source.start();
    this.sources.push(source);
    return source;
  }
}
