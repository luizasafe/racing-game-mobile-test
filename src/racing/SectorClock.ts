// Os três setores da volta e um cronômetro para eles. O adversário adaptativo
// compara o jogador e ele mesmo setor a setor.

/** Metro em que cada setor começa. Valores padrão de Interlagos; sobrescritos por pista. */
export let SECTOR_STARTS: readonly number[] = [0, 1000, 3130];
export const SECTORS = 3;

export function setSectorStarts(starts: readonly number[]) {
  SECTOR_STARTS = starts;
}

export const sectorAt = (meters: number) => SECTOR_STARTS.filter((start) => meters >= start).length - 1;

/** Entrou no setor mais devagar que isto (largada, rodada): o tempo não diz o ritmo dele. */
const ROLLING_KMH = 120;
/** Salto maior que isto entre dois quadros não é o carro andando: ele foi recolocado. */
const JUMP_METERS = 30;

export interface SectorTime {
  sector: number;
  ms: number;
  /** Segundos em que `flawed` esteve ligado. */
  flawedSeconds: number;
}

export class SectorClock {
  private sector = -1;
  private meters: number | null = null;
  private ms = 0;
  private flawedSeconds = 0;
  /** O setor atual foi medido desde o começo. */
  private timed = false;

  constructor(private readonly length: number) {}

  reset() {
    this.meters = null;
    this.timed = false;
  }

  /** Guarda a medida em andamento, para o flashback. */
  remember(): () => void {
    const { sector, meters, ms, flawedSeconds, timed } = this;
    return () => { Object.assign(this, { sector, meters, ms, flawedSeconds, timed }); };
  }

  /** O setor em andamento não vale como tempo. */
  discard() {
    this.timed = false;
  }

  /** Setor em que o carro está, ou -1 antes da primeira medida. */
  get current() {
    return this.sector;
  }

  /** Chame a cada quadro. Devolve o tempo quando um setor inteiro termina. */
  update(delta: number, meters: number, speedKmh: number, flawed: boolean): SectorTime | null {
    const before = this.meters;
    this.meters = meters;
    this.ms += delta * 1000;
    if (flawed) this.flawedSeconds += delta;
    const moved = before === null ? Infinity : ((meters - before + this.length * 1.5) % this.length) - this.length / 2;
    const sector = sectorAt(meters);
    if (Math.abs(moved) > JUMP_METERS) {
      this.sector = sector;
      this.timed = false;
      return null;
    }
    // De ré ou rodando na divisa, o setor só muda para a frente.
    if (sector !== (this.sector + 1) % SECTORS) return null;
    const done = this.timed ? { sector: this.sector, ms: this.ms, flawedSeconds: this.flawedSeconds } : null;
    this.sector = sector;
    this.ms = 0;
    this.flawedSeconds = 0;
    this.timed = speedKmh > ROLLING_KMH;
    return done;
  }
}
