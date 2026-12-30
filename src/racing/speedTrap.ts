// Radar de velocidade no fim da reta principal, pouco antes da freada do S do Senna:
// a velocidade de cada passagem e o recorde do jogador.

/** Metros depois da linha de chegada. Padrão Interlagos; sobrescrito por pista. */
export let SPEED_TRAP_METERS = 130;

export function setSpeedTrapMeters(meters: number) {
  SPEED_TRAP_METERS = meters;
}
/** Um salto maior que isto entre dois quadros é o carro sendo reposto, não uma passagem. */
const JUMP = 60;

export interface TrapReading {
  speed: number;
  /** Recorde depois desta passagem; `null` se ainda não há nenhum. */
  record: number | null;
  /** Esta passagem bateu o recorde que já existia. */
  beaten: boolean;
}

export class SpeedTrap {
  private previous: number | null = null;
  private record: number | null = null;
  private storageKey = '';

  constructor(private readonly trackLength: number, storageKey: string) {
    this.useRecord(storageKey);
  }

  /** Cada carro (os GT3 juntos) guarda o seu recorde, um no seco e outro na chuva. */
  useRecord(storageKey: string) {
    this.storageKey = storageKey;
    this.record = null;
    try {
      const stored = Number(localStorage.getItem(storageKey));
      if (Number.isFinite(stored) && stored > 0) this.record = stored;
    } catch {
      // Sem armazenamento, o recorde vale só até fechar o jogo.
    }
  }

  reset() {
    this.previous = null;
  }

  /**
   * `meters` são os metros andados desde a linha de largada. Devolve a leitura no quadro em que o carro
   * passa pelo radar. Com `counts` falso (volta com flashback) a passagem não vale recorde.
   */
  update(meters: number, speedKmh: number, counts: boolean): TrapReading | null {
    const before = this.previous;
    this.previous = meters;
    if (before === null || meters <= before || meters - before > JUMP) return null;
    const lap = (at: number) => Math.floor((at - SPEED_TRAP_METERS) / this.trackLength);
    if (lap(meters) <= lap(before)) return null;
    const speed = Math.round(speedKmh);
    // De ré ou quase parado não é passagem.
    if (speed < 1) return null;
    const best = this.record;
    if (counts && (best === null || speed > best)) {
      this.record = speed;
      try {
        localStorage.setItem(this.storageKey, String(speed));
      } catch {
        // Falha de persistência não deve interromper a corrida.
      }
    }
    return { speed, record: this.record, beaten: counts && best !== null && speed > best };
  }
}
