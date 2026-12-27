// Gera, no próprio aparelho, os trechos em laço do motor V8 aspirado (estilo AMG GT3).
// Nada de gravações: cada explosão é calculada e passa por um "escapamento" feito de ressonâncias.

export const LOOP_SAMPLE_RATE = 32000;
export const RPM_ANCHORS = [1100, 1900, 3000, 4300, 5800, 7500];

/** Um motor: cilindros, escapamentos e jeito do ronco. Cada carro tem o seu. */
export interface EngineProfile {
  id: string;
  /** Escapamento de cada cilindro, na ordem de explosão (um índice por cilindro). */
  firing: number[];
  /** Volume fixo de cada cilindro. */
  levels: number[];
  /** Ressonâncias de cada escapamento (Hz), uma lista por escapamento. */
  pipes: number[][];
  /** Ruído da explosão: [sem acelerador, com acelerador]. */
  noise: [number, number];
  /** Variação de volume entre explosões: [sem acelerador, com acelerador]. */
  irregular: [number, number];
  /** Afinação do som deste carro (1 = normal). */
  pitch: number;
  /** Semente: faz cada motor ter explosões irregulares diferentes. */
  seed: number;
  /** Turbo: assobio agudo que sobe com o giro. */
  turbo?: boolean;
}

/** V8 de virabrequim cruzado do GT3. Ordem de explosão 1-5-4-2-6-3-7-8. 0 = bancada esquerda, 1 = direita. */
export const GT3_ENGINE: EngineProfile = {
  id: 'gt3',
  firing: [0, 1, 0, 0, 1, 0, 1, 1],
  levels: [1, 0.86, 0.95, 1.08, 0.9, 1.02, 0.84, 0.97],
  pipes: [[92, 205, 470, 1080, 2250], [104, 232, 525, 1210, 2500]],
  noise: [0.3, 0.55],
  irregular: [0.35, 0.14],
  pitch: 1,
  seed: 0,
};

// Motores dos cinco Novatos: quatro cilindros em linha (um escapamento), e o 1.0 turbo de três.
// Diferem em afinação, escapamento, ruído e irregularidade.
const FOUR = [1, 0.95, 1.04, 0.98];
const NOVICE_ENGINES: Record<string, EngineProfile> = {
  trovao: { id: 'trovao', firing: [0, 0, 0, 0], levels: FOUR, pipes: [[120, 260, 560, 1200, 2400]],
    noise: [0.2, 0.35], irregular: [0.2, 0.08], pitch: 1, seed: 11 },
  solenne: { id: 'solenne', firing: [0, 0, 0, 0], levels: [1, 0.9, 1, 0.92], pipes: [[150, 330, 700, 1400, 2700]],
    noise: [0.25, 0.4], irregular: [0.3, 0.12], pitch: 1.05, seed: 23 },
  bravor: { id: 'bravor', firing: [0, 0, 0, 0], levels: [1, 0.97, 1.02, 0.99], pipes: [[100, 230, 520, 1150, 2300]],
    noise: [0.4, 0.7], irregular: [0.25, 0.18], pitch: 0.96, seed: 37 },
  agata: { id: 'agata', firing: [0, 0, 0, 0], levels: [1, 0.82, 1.1, 0.9], pipes: [[130, 290, 640, 1320, 2600]],
    noise: [0.3, 0.45], irregular: [0.4, 0.2], pitch: 1.03, seed: 41 },
  faisca: { id: 'faisca', firing: [0, 0, 0], levels: [1, 0.9, 1.12], pipes: [[85, 190, 430, 980, 2100]],
    noise: [0.3, 0.5], irregular: [0.4, 0.2], pitch: 1, seed: 53, turbo: true },
};

// Os outros dois GT3 têm motores de outro tipo, como nos carros de verdade:
// Velkaro: V8 de plano reto (virabrequim de 90 graus, explosões em intervalo igual, entre as bancadas).
// Ronco agudo, regular e com muito chiado de escapamento, como um Ferrari ou um McLaren de pista.
const VELKARO_ENGINE: EngineProfile = {
  id: 'velkaro',
  firing: [0, 1, 0, 1, 0, 1, 0, 1],
  levels: [1, 0.98, 1.01, 0.99, 1, 0.98, 1.02, 0.99],
  pipes: [[140, 300, 680, 1400, 2800], [148, 315, 700, 1440, 2880]],
  noise: [0.42, 0.75],
  irregular: [0.1, 0.06],
  pitch: 1.1,
  seed: 61,
};

// Lacerta: seis cilindros opostos, como o Porsche 911 GT3: duas bancadas deitadas, uma de cada lado.
// Explosões em intervalo igual de 120 graus, com um latido grave e áspero, mais lento que o V8.
const LACERTA_ENGINE: EngineProfile = {
  id: 'lacerta',
  firing: [0, 1, 0, 1, 0, 1],
  levels: [1, 0.92, 1.04, 0.9, 1.02, 0.94],
  pipes: [[80, 180, 440, 1000, 2050], [88, 195, 470, 1050, 2150]],
  noise: [0.45, 0.7],
  irregular: [0.28, 0.14],
  pitch: 0.92,
  seed: 73,
};

const GT3_ENGINES: Record<string, EngineProfile> = {
  gt3: GT3_ENGINE,
  velkaro: VELKARO_ENGINE,
  lacerta: LACERTA_ENGINE,
};

/** Motor do carro pelo id (um dos três GT3 ou um dos Novatos). */
export function engineFor(carId: string): EngineProfile {
  return NOVICE_ENGINES[carId] ?? GT3_ENGINES[carId] ?? GT3_ENGINE;
}

// Ressonâncias: peso com e sem acelerador.
const PIPE_Q = [3.5, 3, 2.5, 2.2, 1.8];
const LOAD_WEIGHTS = [0.75, 1, 0.95, 0.75, 0.4];
const COAST_WEIGHTS = [1, 0.8, 0.4, 0.16, 0.05];

function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Passa-banda aplicado em duas voltas, para o laço emendar sem estalo. */
function addResonance(input: Float32Array, output: Float32Array, hz: number, q: number, weight: number) {
  const w = (2 * Math.PI * hz) / LOOP_SAMPLE_RATE;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b = alpha / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < input.length; i++) {
      const x = input[i];
      const y = b * x - b * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      if (pass === 1) output[i] += y * weight;
    }
  }
}

/** Um laço sem emendas do motor girando a `rpm`, com (`load`) ou sem acelerador. */
export function renderEngineLoop(rpm: number, load: boolean, engine: EngineProfile = GT3_ENGINE) {
  const rand = random(Math.round(rpm) * 2 + (load ? 1 : 0) + engine.seed * 1000);
  const count = engine.firing.length;
  const cycleSeconds = 120 / rpm; // um ciclo completo = duas voltas do virabrequim
  const cycles = Math.max(8, Math.round(1.6 / cycleSeconds));
  const length = Math.round(cycles * cycleSeconds * LOOP_SAMPLE_RATE);
  const interval = (cycleSeconds / count) * LOOP_SAMPLE_RATE;
  const banks = engine.pipes.map(() => new Float32Array(length));

  const attack = (load ? 0.0007 : 0.0014) * LOOP_SAMPLE_RATE;
  const noiseDecay = Math.min(interval * 0.6, 0.004 * LOOP_SAMPLE_RATE);
  const noiseLevel = engine.noise[load ? 1 : 0];
  const irregular = engine.irregular[load ? 1 : 0];
  const span = Math.ceil(attack * 9);

  for (let cycle = 0; cycle < cycles; cycle++) {
    for (let k = 0; k < count; k++) {
      const start = Math.round((cycle * count + k) * interval + (rand() - 0.5) * interval * 0.05);
      const level = engine.levels[k] * (1 + (rand() - 0.5) * irregular * 2);
      const bank = banks[engine.firing[k]];
      for (let i = 0; i < span; i++) {
        const t = i / attack;
        const pressure = t * Math.exp(1 - t);
        const noise = (rand() * 2 - 1) * noiseLevel * Math.exp(-i / noiseDecay);
        bank[(start + i + length) % length] += level * (pressure + noise);
      }
    }
  }

  const out = new Float32Array(length);
  const weights = load ? LOAD_WEIGHTS : COAST_WEIGHTS;
  banks.forEach((bank, side) => {
    engine.pipes[side].forEach((hz, i) => addResonance(bank, out, hz, PIPE_Q[i], weights[i]));
    for (let i = 0; i < length; i++) out[i] += bank[i] * 0.12;
  });

  // Remove graves que o alto-falante do celular não reproduz e satura como um escapamento de corrida.
  let mean = 0, square = 0;
  for (let i = 0; i < length; i++) mean += out[i];
  mean /= length;
  for (let i = 0; i < length; i++) { out[i] -= mean; square += out[i] * out[i]; }
  const scale = (load ? 1.7 : 0.9) / (Math.sqrt(square / length) || 1);
  square = 0;
  for (let i = 0; i < length; i++) { out[i] = Math.tanh(out[i] * scale); square += out[i] * out[i]; }
  const level = 0.25 / (Math.sqrt(square / length) || 1);
  for (let i = 0; i < length; i++) out[i] = Math.max(-1, Math.min(1, out[i] * level));
  return out;
}
