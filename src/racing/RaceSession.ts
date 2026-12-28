// Uma corrida com número de voltas: tempo total, posição e chegada.
// As voltas do jogador vêm do cronômetro (que confere os trechos da pista);
// as dos outros carros, dos metros que eles andaram desde a linha.

export interface Racer {
  id: number;
  /** Como ele aparece no resultado. */
  name: string;
  /** Metros desde a linha de largada; `null` quando não está na pista. */
  meters: number | null;
  /**
   * Só na corrida online: o tempo de chegada que o aparelho dele mandou, ou
   * `null` antes disso. As posições chegam atrasadas, e decidir por elas faria
   * mais de um vencer uma chegada apertada.
   */
  finishMs?: number | null;
}

export interface RaceProgress {
  /** Volta em andamento no cronômetro; 0 antes de cruzar a linha pela primeira vez. */
  lap: number;
  lastLapMs: number | null;
  /** Metros do jogador desde a linha de largada. */
  meters: number;
  /** Os outros carros; vazio quando corre sozinho. */
  others: readonly Racer[];
  /** Só na corrida online: o relógio que começa junto em todos os aparelhos. */
  clockMs?: number;
}

export interface RaceResult {
  laps: number;
  /** 1 é a vitória; `null` quando correu sozinho. */
  position: number | null;
  timeMs: number;
  lapTimesMs: number[];
  /** Os outros, por ordem de chegada; tempo `null` em quem ainda não chegou. */
  others: { name: string; timeMs: number | null }[];
  /** Lugar no primeiro quadro com a corrida andando; `null` quando corre sozinho. */
  startPosition?: number | null;
}

export class RaceSession {
  /** 0 é o treino livre: sem chegada. */
  private laps = 0;
  private running = false;
  private clockMs = 0;
  private lap = 0;
  private lapTimes: number[] = [];
  /** Quem já chegou, mesmo que tenha saído depois. */
  private readonly finishers = new Map<number, { name: string; timeMs: number }>();
  private result: RaceResult | null = null;
  private position: number | null = null;
  /** Lugar no grid, lido no primeiro quadro com a corrida andando; `null` se largou lado a lado. */
  private startPosition: number | null = null;
  private gridRead = false;

  constructor(private readonly trackLength: number) {}

  /** Carros no grid: zera tudo. */
  reset(laps: number) {
    this.laps = laps;
    this.running = false;
    this.clockMs = 0;
    this.lap = 0;
    this.lapTimes = [];
    this.finishers.clear();
    this.result = null;
    this.position = null;
    this.startPosition = null;
    this.gridRead = false;
  }

  /** As luzes apagaram. */
  go() {
    this.running = true;
  }

  get totalLaps() {
    return this.laps;
  }

  get timeMs() {
    return this.result?.timeMs ?? this.clockMs;
  }

  /** 1 é o primeiro; `null` quando corre sozinho. */
  get place() {
    return this.position;
  }

  /** O jogador já recebeu a bandeirada. */
  get finished() {
    return this.result !== null;
  }

  get summary(): RaceResult | null {
    return this.result;
  }

  /** Guarda a corrida em andamento, para o flashback. */
  remember(): () => void {
    const { clockMs, lap, position } = this, lapTimes = [...this.lapTimes], finishers = [...this.finishers];
    return () => {
      Object.assign(this, { clockMs, lap, position, lapTimes: [...lapTimes] });
      this.finishers.clear();
      for (const [id, arrival] of finishers) this.finishers.set(id, arrival);
    };
  }

  /** Chame a cada quadro com o jogo andando. Devolve `true` quando o resultado muda. */
  update(deltaSeconds: number, { lap, lastLapMs, meters, others, clockMs }: RaceProgress): boolean {
    if (!this.running) return false;
    this.clockMs = clockMs === undefined ? this.clockMs + Math.max(0, Math.min(deltaSeconds, 0.1)) * 1000 : Math.max(0, clockMs);

    const distance = this.laps * this.trackLength;
    if (this.laps) {
      for (const { id, name, meters: ran, finishMs } of others) {
        if (this.finishers.has(id)) continue;
        const timeMs = finishMs === undefined ? (ran !== null && ran >= distance ? this.clockMs : null) : finishMs;
        if (timeMs !== null) this.finishers.set(id, { name, timeMs });
      }
    }
    if (this.result) return this.refreshResult(others);

    if (lap > this.lap) {
      if (this.lap > 0 && lastLapMs !== null) this.lapTimes.push(lastLapMs);
      this.lap = lap;
    }
    const racing = others.filter(({ id, meters: ran }) => ran !== null && !this.finishers.has(id));
    this.position = racing.length + this.finishers.size === 0 ? null
      : 1 + this.finishers.size + racing.filter((racer) => racer.meters! > meters).length;
    if (!this.gridRead && this.laps && this.position !== null) {
      this.gridRead = true;
      // Lado a lado ninguém está na frente: centímetros não viram posição de largada.
      const sideBySide = racing.some((racer) => Math.abs(racer.meters! - meters) < 1);
      this.startPosition = sideBySide ? null : this.position;
    }

    if (!this.laps || this.lap <= this.laps) return false;
    this.result = { laps: this.laps, position: null, timeMs: this.clockMs, lapTimesMs: [...this.lapTimes], others: [], startPosition: this.startPosition };
    this.refreshResult(others);
    return true;
  }

  /** A chegada de um amigo pode ser avisada depois de ele já ter vencido. */
  private refreshResult(others: readonly Racer[]) {
    const result = this.result!, before = JSON.stringify(result);
    const arrived = [...this.finishers.values()].sort((a, b) => a.timeMs - b.timeMs);
    const missing = others.filter(({ id, meters }) => meters !== null && !this.finishers.has(id))
      .sort((a, b) => b.meters! - a.meters!).map(({ name }) => ({ name, timeMs: null }));
    result.others = [...arrived, ...missing];
    if (result.others.length) result.position = 1 + arrived.filter(({ timeMs }) => timeMs < result.timeMs).length;
    this.position = result.position;
    return JSON.stringify(result) !== before;
  }
}
