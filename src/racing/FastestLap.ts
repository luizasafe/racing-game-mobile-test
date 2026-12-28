// A volta mais rápida da corrida, como na TV. A do jogador vem do cronômetro;
// a dos outros carros é contada pelos metros que cada um andou desde a linha.

export interface LapRacer {
  id: number;
  name: string;
  /** Metros desde a linha de largada; `null` quando não está na pista. */
  meters: number | null;
}

export interface FastestLapFrame {
  /** Relógio da corrida neste quadro. */
  clockMs: number;
  /** Voltas da corrida; 0 é sem limite. */
  laps: number;
  /** Volta em andamento no cronômetro do jogador. */
  lap: number;
  lastLapMs: number | null;
  /** A última volta do jogador teve flashback: não vale. */
  rewound: boolean;
  /** O recorde do jogador, já com a última volta. */
  bestLapMs: number | null;
  others: readonly LapRacer[];
}

export interface FastLap {
  /** `null` é o jogador. */
  name: string | null;
  ms: number;
}

interface Trace {
  meters: number;
  clockMs: number;
  /** Quando passou pela última linha; `null` sem volta começada. */
  lineMs: number | null;
}

export class FastestLap {
  private bestMs: number | null = null;
  private lap = 0;
  /** Recorde do jogador antes da volta em andamento. */
  private record: number | null = null;
  private traces = new Map<number, Trace>();

  constructor(private readonly trackLength: number) {}

  reset() {
    this.bestMs = this.record = null;
    this.lap = 0;
    this.traces.clear();
  }

  /** Para o flashback. */
  remember(): () => void {
    const { bestMs, lap, record } = this, traces = [...this.traces].map(([id, trace]) => [id, { ...trace }] as const);
    return () => {
      Object.assign(this, { bestMs, lap, record });
      this.traces = new Map(traces.map(([id, trace]) => [id, { ...trace }]));
    };
  }

  /**
   * Devolve a volta que acabou de virar a mais rápida neste quadro. Com outros
   * carros na pista, vale a melhor entre todos; sozinho, o recorde do jogador.
   */
  update({ clockMs, laps, lap, lastLapMs, rewound, bestLapMs, others }: FastestLapFrame): FastLap | null {
    let found: FastLap | null = null;
    const offer = (name: string | null, ms: number) => {
      if (this.bestMs !== null && ms >= this.bestMs) return;
      this.bestMs = ms;
      found = { name, ms };
    };

    for (const { id, name, meters } of others) {
      if (meters === null) { this.traces.delete(id); continue; }
      const before = this.traces.get(id);
      const trace: Trace = { meters, clockMs, lineMs: before?.lineMs ?? null };
      this.traces.set(id, trace);
      if (!before) continue;
      const ran = meters - before.meters;
      // Um salto destes é carro que sumiu e voltou: a volta em andamento não vale.
      if (Math.abs(ran) > this.trackLength / 4) { trace.lineMs = null; continue; }
      const line = Math.floor(meters / this.trackLength);
      if (ran <= 0 || line <= Math.floor(before.meters / this.trackLength) || line < 0) continue;
      const share = (line * this.trackLength - before.meters) / ran;
      const crossedMs = before.clockMs + (clockMs - before.clockMs) * share;
      if (trace.lineMs !== null && (!laps || line <= laps)) offer(name, crossedMs - trace.lineMs);
      trace.lineMs = crossedMs;
    }

    if (lap > this.lap) {
      if (this.lap > 0 && lastLapMs !== null && !rewound) {
        if (others.length) offer(null, lastLapMs);
        // Sozinho só há o que avisar quando já existia um recorde a bater.
        else if (this.record !== null && lastLapMs < this.record) found = { name: null, ms: lastLapMs };
      }
      this.lap = lap;
      this.record = bestLapMs;
    } else if (lap === 0) {
      this.record = bestLapMs;
    }
    return found;
  }
}
