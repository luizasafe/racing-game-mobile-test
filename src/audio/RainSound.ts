// Chuva: um chiado contínuo no teto e, com o carro andando, a água nos pneus.

const SECONDS = 4;
const RAIN_VOLUME = 0.05;
const TYRES_VOLUME = 0.11;
const FAST_KMH = 200;

export class RainSound {
  private readonly rain: GainNode;
  private readonly tyres: GainNode;
  private readonly source: AudioBufferSourceNode;

  constructor(private readonly context: AudioContext, destination: AudioNode) {
    const { sampleRate } = context;
    const buffer = context.createBuffer(1, SECONDS * sampleRate, sampleRate), samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.source = context.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;
    this.rain = this.band('highpass', 1800, destination);
    this.tyres = this.band('bandpass', 900, destination);
    this.source.start();
  }

  private band(type: BiquadFilterType, hz: number, destination: AudioNode) {
    const filter = this.context.createBiquadFilter(), gain = this.context.createGain();
    filter.type = type;
    filter.frequency.value = hz;
    filter.Q.value = 0.5;
    gain.gain.value = 0;
    this.source.connect(filter).connect(gain).connect(destination);
    return gain;
  }

  update(wet: boolean, speedKmh: number) {
    const now = this.context.currentTime, speed = Math.min(1, speedKmh / FAST_KMH);
    this.rain.gain.setTargetAtTime(wet ? RAIN_VOLUME : 0, now, 0.3);
    this.tyres.gain.setTargetAtTime(wet ? TYRES_VOLUME * speed : 0, now, 0.15);
  }

  dispose() {
    this.source.stop();
  }
}
