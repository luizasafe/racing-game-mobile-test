// Uma corrida com número de voltas: tempo total, posição e chegada.
// As voltas do jogador vêm do cronômetro (que confere os trechos da pista);
// as do outro carro, dos metros que ele andou desde a linha.

export interface RaceProgress {
  /** Volta em andamento no cronômetro; 0 antes de cruzar a linha pela primeira vez. */
  lap: number;
  lastLapMs: number | null;
  /** Metros do jogador desde a linha de largada. */
  meters: number;
  /** O mesmo para o outro carro; `null` quando corre sozinho. */
  otherMeters: number | null;
  /**
   * Só na corrida online: o relógio que começa junto nos dois aparelhos e o
   * tempo de chegada que o amigo mandou. As posições dele chegam atrasadas, e
   * decidir por elas faria os dois vencerem uma chegada apertada.
   */
  online?: { clockMs: number; friendFinishMs: number | null };
}

export interface RaceResult {
  laps: number;
  /** 1 ou 2; `null` quando correu sozinho. */
  position: number | null;
  timeMs: number;
  lapTimesMs: number[];
  /** Tempo total do outro carro; `null` enquanto ele não chega. */
  otherTimeMs: number | null;
}

export class RaceSession {
  /** 0 é o treino livre: sem chegada. */
  private laps = 0;
  private running = false;
  private clockMs = 0;
  private lap = 0;
  private lapTimes: number[] = [];
  private otherTimeMs: number | null = null;
  private result: RaceResult | null = null;
  private position: number | null = null;

  constructor(private readonly trackLength: number) {}

  /** Carros no grid: zera tudo. */
  reset(laps: number) {
    this.laps = laps;
    this.running = false;
    this.clockMs = 0;
    this.lap = 0;
    this.lapTimes = [];
    this.otherTimeMs = null;
    this.result = null;
    this.position = null;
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

  /** 1 ou 2; `null` quando corre sozinho. */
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

  /** Chame a cada quadro com o jogo andando. Devolve `true` quando o resultado muda. */
  update(deltaSeconds: number, progress: RaceProgress): boolean {
    if (!this.running) return false;
    const { lap, lastLapMs, meters, otherMeters, online } = progress;
    if (online) this.clockMs = Math.max(0, online.clockMs);
    else this.clockMs += Math.max(0, Math.min(deltaSeconds, 0.1)) * 1000;
    let changed = false;

    const distance = this.laps * this.trackLength;
    const arrived = online ? online.friendFinishMs !== null : otherMeters !== null && otherMeters >= distance;
    if (this.laps && this.otherTimeMs === null && arrived) {
      this.otherTimeMs = online?.friendFinishMs ?? this.clockMs;
      if (this.result) {
        this.result.otherTimeMs = this.otherTimeMs;
        // O aviso do amigo pode chegar depois de ele já ter vencido.
        this.position = this.result.position = this.otherTimeMs < this.result.timeMs ? 2 : 1;
        changed = true;
      }
    }
    if (this.result) return changed;

    if (lap > this.lap) {
      if (this.lap > 0 && lastLapMs !== null) this.lapTimes.push(lastLapMs);
      this.lap = lap;
    }
    if (otherMeters === null) this.position = null;
    else this.position = this.otherTimeMs !== null || otherMeters > meters ? 2 : 1;

    if (this.laps && this.lap > this.laps) {
      if (online && this.position !== null) this.position = this.otherTimeMs !== null && this.otherTimeMs < this.clockMs ? 2 : 1;
      this.result = {
        laps: this.laps, position: this.position, timeMs: this.clockMs,
        lapTimesMs: [...this.lapTimes], otherTimeMs: this.otherTimeMs,
      };
      return true;
    }
    return false;
  }
}
