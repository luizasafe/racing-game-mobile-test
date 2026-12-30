// Classificação: antes da corrida, o jogador faz voltas sozinho na pista e a
// melhor delas é comparada com a do adversário para decidir quem larga na frente.

export interface QualifyingTime {
  name: string;
  ms: number;
}

export interface QualifyingResult {
  /** Todos, do mais rápido ao mais lento; `you` marca o jogador. */
  grid: (QualifyingTime & { you: boolean })[];
  /** Vaga do jogador, de 0 (pole) em diante. */
  playerSlot: number;
}

export class Qualifying {
  private bestMs: number | null = null;
  private rivals: QualifyingTime[] = [];
  private running = false;

  get active() {
    return this.running;
  }

  /** `rivals` traz a volta que cada adversário fez. */
  start(rivals: QualifyingTime[]) {
    this.running = true;
    this.bestMs = null;
    this.rivals = [...rivals].sort((a, b) => a.ms - b.ms);
  }

  /** O jogador completou uma volta: fica a melhor. Nulo fora da classificação. */
  lap(lapMs: number): QualifyingResult | null {
    if (!this.running) return null;
    this.bestMs = Math.min(lapMs, this.bestMs ?? Infinity);
    const mine = { name: 'Você', ms: this.bestMs, you: true };
    const playerSlot = this.rivals.filter(({ ms }) => ms < mine.ms).length;
    const grid = this.rivals.map((rival) => ({ ...rival, you: false }));
    grid.splice(playerSlot, 0, mine);
    return { grid, playerSlot };
  }

  stop() {
    this.running = false;
  }
}
