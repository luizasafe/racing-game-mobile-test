import { TRACK } from '../tracks/trackConfigs';

export interface TrackGate {
  x: number;
  z: number;
  tangentX: number;
  tangentZ: number;
}

/** Setor terminado há menos que isto a mais que na volta anterior: mesmo ritmo. */
const SAME_PACE_MS = 100;

/**
 * Cor do setor: roxo bateu o seu recorde nele; verde repetiu ou melhorou a última volta;
 * amarelo ficou mais lento que a última volta; `first` não tem com o que comparar.
 */
export type SectorMark = 'purple' | 'green' | 'yellow' | 'first';

export interface SectorSplit {
  ms: number;
  mark: SectorMark;
}

export type LapSectors = readonly (SectorSplit | null)[];

export interface LapSnapshot {
  /** 0 enquanto o carro ainda não cruzou a linha de largada. */
  lap: number;
  elapsedMs: number;
  lastLapMs: number | null;
  bestLapMs: number | null;
  checkpoint: number;
  checkpointCount: number;
  /** Setores já terminados da volta atual; nulo nos que faltam. */
  sectors: LapSectors;
  /** Os da última volta completa. */
  lastSectors: LapSectors;
}

export class LapTimer {
  private previous: { x: number; z: number } | null = null;
  private elapsedMs = 0;
  private running = false;
  private lap = 0;
  private checkpoint = 0;
  private lastLapMs: number | null = null;
  private bestLapMs: number | null = null;
  /** Houve flashback na volta em andamento: ela não vale recorde. */
  private rewound = false;
  /** O mesmo, para a última volta completa. */
  lastLapRewound = false;
  /** Setores da volta atual e da anterior. São trocados inteiros, nunca alterados. */
  private sectors: LapSectors;
  private lastSectors: LapSectors;
  private bestSectors: (number | null)[] = [];
  /** Tempo da volta no fim do setor anterior. */
  private splitMs = 0;

  constructor(
    private readonly finish: TrackGate,
    private readonly checkpoints: TrackGate[],
    private readonly halfWidth: number,
    private storageKey: string,
  ) {
    this.sectors = this.lastSectors = this.noSectors();
    this.useRecord(storageKey);
  }

  private noSectors(): LapSectors {
    return Array<null>(this.checkpoints.length + 1).fill(null);
  }

  /** Cada pista guarda o próprio recorde, um no seco e outro na chuva. */
  useRecord(storageKey: string) {
    this.storageKey = storageKey;
    this.bestLapMs = null;
    try {
      const stored = Number(localStorage.getItem(this.storageKey));
      if (Number.isFinite(stored) && stored > 0) this.bestLapMs = stored;
    } catch {
      // Armazenamento indisponível: o cronômetro continua funcionando em memória.
    }
    let saved: unknown = null;
    try {
      saved = JSON.parse(localStorage.getItem(`${this.storageKey}-sectors${TRACK.sectorsId}`) ?? 'null');
    } catch {
      // Sem os setores guardados, eles são aprendidos de novo.
    }
    this.bestSectors = Array.from({ length: this.checkpoints.length + 1 }, (_, i) => {
      const ms: unknown = Array.isArray(saved) ? saved[i] : null;
      return typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : null;
    });
  }

  /** Recordes de setor medidos em outro lugar (o adversário adaptativo já guardava os do GT3). */
  seedSectors(times: readonly (number | null)[]) {
    this.bestSectors = this.bestSectors.map((best, i) => {
      const other = times[i] ?? null;
      return other !== null && (best === null || other < best) ? other : best;
    });
  }

  private finishSector(index: number) {
    const ms = this.elapsedMs - this.splitMs;
    this.splitMs = this.elapsedMs;
    const best = this.bestSectors[index], last = this.lastSectors[index]?.ms;
    // Como no recorde da volta: com flashback, não vale.
    const record = !this.rewound && (best === null || ms < best);
    const mark: SectorMark = record && best !== null ? 'purple'
      : last === undefined ? 'first' : ms <= last + SAME_PACE_MS ? 'green' : 'yellow';
    this.sectors = this.sectors.map((split, i) => (i === index ? { ms, mark } : split));
    if (!record) return;
    this.bestSectors[index] = ms;
    try {
      localStorage.setItem(`${this.storageKey}-sectors${TRACK.sectorsId}`, JSON.stringify(this.bestSectors));
    } catch {
      // Falha de persistência não deve interromper a corrida.
    }
  }

  private crossedGate(from: { x: number; z: number }, to: { x: number; z: number }, gate: TrackGate): boolean {
    const tx = gate.tangentX;
    const tz = gate.tangentZ;
    const before = (from.x - gate.x) * tx + (from.z - gate.z) * tz;
    const after = (to.x - gate.x) * tx + (to.z - gate.z) * tz;
    if (before > 0 || after <= 0 || after - before <= 0) return false;

    const amount = -before / (after - before);
    const crossX = from.x + (to.x - from.x) * amount;
    const crossZ = from.z + (to.z - from.z) * amount;
    const sideX = -tz;
    const sideZ = tx;
    const lateral = Math.abs((crossX - gate.x) * sideX + (crossZ - gate.z) * sideZ);
    return lateral <= this.halfWidth;
  }

  update(position: { x: number; z: number }, deltaSeconds: number): LapSnapshot {
    if (this.previous) {
      if (this.running) this.elapsedMs += Math.max(0, Math.min(deltaSeconds, 0.1)) * 1000;

      if (!this.running) {
        // O tempo só começa na linha, para a primeira volta ter a mesma distância das demais.
        if (this.crossedGate(this.previous, position, this.finish)) {
          this.running = true;
          this.lap = 1;
        }
      } else if (this.checkpoint < this.checkpoints.length) {
        if (this.crossedGate(this.previous, position, this.checkpoints[this.checkpoint])) {
          this.finishSector(this.checkpoint);
          this.checkpoint++;
        }
      } else if (this.crossedGate(this.previous, position, this.finish)) {
        this.finishSector(this.checkpoints.length);
        this.lastSectors = this.sectors;
        this.sectors = this.noSectors();
        this.splitMs = 0;
        this.lastLapMs = this.elapsedMs;
        this.lastLapRewound = this.rewound;
        this.rewound = false;
        if (!this.lastLapRewound && (this.bestLapMs === null || this.lastLapMs < this.bestLapMs)) {
          this.bestLapMs = this.lastLapMs;
          try {
            localStorage.setItem(this.storageKey, String(this.bestLapMs));
          } catch {
            // Falha de persistência não deve interromper a corrida.
          }
        }
        this.lap++;
        this.elapsedMs = 0;
        this.checkpoint = 0;
      }
    }
    this.previous = { x: position.x, z: position.z };
    return this.snapshot();
  }

  resetRun(): void {
    this.previous = null;
    this.elapsedMs = 0;
    this.running = false;
    this.lap = 0;
    this.checkpoint = 0;
    this.lastLapMs = null;
    this.sectors = this.lastSectors = this.noSectors();
    this.splitMs = 0;
    this.rewound = this.lastLapRewound = false;
  }

  /** Guarda a volta em andamento, para o flashback. O recorde já marcado fica. */
  remember(): () => void {
    const { previous, elapsedMs, running, lap, checkpoint, lastLapMs, rewound, lastLapRewound, sectors, lastSectors, splitMs } = this;
    return () => { Object.assign(this, { previous, elapsedMs, running, lap, checkpoint, lastLapMs, rewound, lastLapRewound, sectors, lastSectors, splitMs }); };
  }

  /** A volta em andamento não vale recorde, por causa de um flashback. */
  get isRewound() {
    return this.rewound;
  }

  /** A volta em andamento passou por um flashback. */
  markRewound() {
    this.rewound = true;
  }

  snapshot(): LapSnapshot {
    return {
      lap: this.lap,
      elapsedMs: this.elapsedMs,
      lastLapMs: this.lastLapMs,
      bestLapMs: this.bestLapMs,
      checkpoint: this.checkpoint,
      checkpointCount: this.checkpoints.length,
      sectors: this.sectors,
      lastSectors: this.lastSectors,
    };
  }
}

export function formatLapTime(milliseconds: number | null): string {
  if (milliseconds === null || !Number.isFinite(milliseconds)) return '--:--.---';
  const total = Math.max(0, Math.floor(milliseconds));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}
