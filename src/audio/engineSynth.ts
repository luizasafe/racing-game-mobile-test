// Gera, no próprio aparelho, os trechos em laço do motor V8 aspirado (estilo AMG GT3).
// Nada de gravações: cada explosão é calculada e passa por um "escapamento" feito de ressonâncias.

export const LOOP_SAMPLE_RATE = 32000;
export const RPM_ANCHORS = [1100, 1900, 3000, 4300, 5800, 7500];

// Ordem de explosão 1-5-4-2-6-3-7-8 num V8 de virabrequim cruzado. 0 = bancada esquerda, 1 = direita.
// As explosões de cada bancada ficam irregulares: é o que dá o "ronco borbulhado".
const BANKS = [0, 1, 0, 0, 1, 0, 1, 1];
// Pequenas diferenças fixas entre cilindros.
const CYLINDER_LEVEL = [1, 0.86, 0.95, 1.08, 0.9, 1.02, 0.84, 0.97];

// Ressonâncias de cada escapamento (Hz) e o peso com e sem acelerador.
const PIPES = [[92, 205, 470, 1080, 2250], [104, 232, 525, 1210, 2500]];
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
export function renderEngineLoop(rpm: number, load: boolean) {
  const rand = random(Math.round(rpm) * 2 + (load ? 1 : 0));
  const cycleSeconds = 120 / rpm; // um ciclo completo = duas voltas do virabrequim
  const cycles = Math.max(8, Math.round(1.6 / cycleSeconds));
  const length = Math.round(cycles * cycleSeconds * LOOP_SAMPLE_RATE);
  const interval = (cycleSeconds / 8) * LOOP_SAMPLE_RATE;
  const banks = [new Float32Array(length), new Float32Array(length)];

  const attack = (load ? 0.0007 : 0.0014) * LOOP_SAMPLE_RATE;
  const noiseDecay = Math.min(interval * 0.6, 0.004 * LOOP_SAMPLE_RATE);
  const noiseLevel = load ? 0.55 : 0.3;
  const irregular = load ? 0.14 : 0.35;
  const span = Math.ceil(attack * 9);

  for (let cycle = 0; cycle < cycles; cycle++) {
    for (let k = 0; k < 8; k++) {
      const start = Math.round((cycle * 8 + k) * interval + (rand() - 0.5) * interval * 0.05);
      const level = CYLINDER_LEVEL[k] * (1 + (rand() - 0.5) * irregular * 2);
      const bank = banks[BANKS[k]];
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
    PIPES[side].forEach((hz, i) => addResonance(bank, out, hz, PIPE_Q[i], weights[i]));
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
