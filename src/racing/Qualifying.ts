// Classificação: antes da corrida, o jogador faz voltas sozinho na pista e a
// melhor delas é comparada com a do adversário para decidir quem larga na frente.

export interface QualifyingResult {
  playerMs: number;
  rivalMs: number;
  playerOnPole: boolean;
}

/** Quanto a volta do adversário varia de uma classificação para outra. */
const RIVAL_SPREAD = 0.008;

export class Qualifying {
  private bestMs: number | null = null;
  private rivalMs = 0;
  private running = false;

  get active() {
    return this.running;
  }

  /** `rivalLapMs` é a volta típica do adversário; o tempo dele é sorteado em volta dela. */
  start(rivalLapMs: number, random = Math.random) {
    this.running = true;
    this.bestMs = null;
    this.rivalMs = Math.round(rivalLapMs * (1 + (random() * 2 - 1) * RIVAL_SPREAD));
  }

  /** O jogador completou uma volta: fica a melhor. Nulo fora da classificação. */
  lap(lapMs: number): QualifyingResult | null {
    if (!this.running) return null;
    this.bestMs = Math.min(lapMs, this.bestMs ?? Infinity);
    return { playerMs: this.bestMs, rivalMs: this.rivalMs, playerOnPole: this.bestMs <= this.rivalMs };
  }

  stop() {
    this.running = false;
  }
}
