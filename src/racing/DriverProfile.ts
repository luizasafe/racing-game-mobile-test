import type { RacingLine } from './racingLine';

// O que o jogo aprende com as voltas do piloto, e que o adversário usa para
// pilotar parecido: três notas, o tempo que ele costuma fazer e onde ele erra.
// Fica guardado só no aparelho.

export interface Skills {
  /** De 0 a 100. Direção: manter o carro dentro da pista. */
  steering: number;
  /** Frenagem: chegar às curvas na velocidade certa, nem antes nem depois. */
  braking: number;
  /** Agressividade: quanto anda perto (ou além) do limite nas curvas. */
  aggression: number;
}

/** O resumo de uma volta completa, como no relatório da volta. */
export interface LapSummary {
  lapMs: number;
  offMs: number;
  hits: number;
  /** Um item por trecho: metro, velocidade na entrada e maior afastamento do centro (±100 é a borda). */
  bins: ReadonlyArray<{ meters: number; entryKmh: number; side: number }>;
}

export interface LapRating extends Skills {
  lapMs: number;
}

interface StoredProfile {
  laps: LapRating[];
  trouble: number[];
  /** Correção do ritmo do adversário, para o tempo dele bater com o do piloto. */
  trim: number;
  /** Quanto o modo adaptativo estava apertando. Não existia nos perfis antigos. */
  demand?: number;
}

const STORAGE_KEY = 'racing-lab-rival-v1';
const BIN_METERS = 50;
/** Voltas recentes que contam. */
const MEMORY = 5;
/** Quanto uma volta nova pesa na lembrança de onde o piloto erra. */
const TROUBLE_WEIGHT = 0.25;
/** Em quantas voltas o adversário adaptativo tenta desfazer a vantagem de quem está à frente. */
const CATCH_UP_LAPS = 4;
/** O máximo que ele aperta ou alivia, em segundos por volta. */
const DEMAND_LIMIT = 8;
/** Mais rápido que isto ele não consegue, por mais que aperte: é o limite do carro com este piloto. */
const FASTEST_LAP_MS = 103500;
/** Trecho em que a linha pede menos que isto é curva; acima, o carro raramente chega ao limite. */
const CORNER_KMH = 190;

/**
 * Ponto de partida: as três voltas que o Asafe mandou em 23/12/2026, medidas
 * com as mesmas contas de `rateLap`. Cada volta nova no aparelho substitui uma.
 */
const FIRST_LAPS: LapRating[] = [
  { lapMs: 110134, steering: 31, braking: 72, aggression: 68 },
  { lapMs: 110939, steering: 54, braking: 49, aggression: 56 },
  { lapMs: 112119, steering: 54, braking: 48, aggression: 57 },
];
/** Metro do trecho e em quantas daquelas voltas o carro saiu ali. */
const FIRST_TROUBLE: Record<number, number> = {
  350: 0.33, 400: 0.67, 450: 1, 500: 0.67, 750: 0.33, 800: 0.33, 850: 0.33, 1250: 0.33, 1450: 0.33, 1500: 0.33,
  2000: 0.67, 2300: 0.67, 2450: 0.33, 2650: 0.33, 2700: 0.67, 2750: 0.33, 3200: 0.67, 3250: 0.33, 3300: 0.33,
  3450: 0.33, 3500: 0.33, 3550: 0.33, 3600: 0.33, 3750: 0.33, 3950: 0.33, 4000: 0.33, 4050: 0.33, 4100: 0.33,
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

/** Notas de uma volta, comparando o que o piloto fez com a linha ideal. */
export function rateLap(lap: LapSummary, line: RacingLine, spacing: number): LapRating {
  const { maxSpeed } = line;
  const idealAt = (meters: number) => maxSpeed[Math.round(meters / spacing) % maxSpeed.length] * 3.6;
  const misses: number[] = [], pushes: number[] = [];
  for (const { meters, entryKmh } of lap.bins) {
    const ideal = idealAt(meters);
    if (ideal > CORNER_KMH) continue;
    pushes.push(entryKmh / ideal);
    // Freada: a velocidade ideal ainda está caindo.
    if (idealAt(meters + 20) < ideal - 4) misses.push(Math.abs(entryKmh / ideal - 1));
  }
  const offShare = lap.offMs / lap.lapMs;
  return {
    lapMs: lap.lapMs,
    steering: Math.round(clamp(100 * Math.exp(-offShare * 9) - lap.hits * 6, 0, 100)),
    braking: Math.round(clamp(100 - mean(misses) * 260, 0, 100)),
    aggression: Math.round(clamp((mean(pushes) - 0.6) * 200, 0, 100)),
  };
}

export class DriverProfile {
  private laps = FIRST_LAPS;
  private trouble: number[];
  trim = 0;
  /** Segundos por volta que o adversário tenta ser mais rápido (ou mais lento, se negativo) que o piloto. */
  demand = 0;

  constructor(private readonly line: RacingLine, private readonly spacing: number) {
    const count = Math.ceil((line.points.length * spacing) / BIN_METERS);
    this.trouble = Array.from({ length: count }, (_, i) => FIRST_TROUBLE[i * BIN_METERS] ?? 0);
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as StoredProfile | null;
      const valid = (values: unknown[]) => values.every((value) => typeof value === 'number' && Number.isFinite(value));
      if (stored?.laps?.length && stored.trouble?.length === count && valid([...stored.trouble, stored.trim])
        && stored.laps.every((lap) => valid([lap.lapMs, lap.steering, lap.braking, lap.aggression]))) {
        this.laps = stored.laps;
        this.trouble = stored.trouble;
        this.trim = stored.trim;
        if (valid([stored.demand])) this.demand = clamp(stored.demand!, -DEMAND_LIMIT, DEMAND_LIMIT);
      }
    } catch {
      // Sem armazenamento (ou dado estragado): segue com o ponto de partida.
    }
  }

  /** Média das voltas recentes. */
  get skills(): Skills {
    const average = (key: keyof Skills) => Math.round(mean(this.laps.map((lap) => lap[key])));
    return { steering: average('steering'), braking: average('braking'), aggression: average('aggression') };
  }

  /** O tempo típico do piloto: a volta do meio entre as recentes, para uma batida não pesar. */
  get lapMs() {
    const times = this.laps.map((lap) => lap.lapMs).sort((a, b) => a - b), middle = (times.length - 1) / 2;
    return (times[Math.floor(middle)] + times[Math.ceil(middle)]) / 2;
  }

  /** O tempo que o adversário adaptativo procura fazer. */
  get targetMs() {
    return Math.max(FASTEST_LAP_MS, this.lapMs - this.demand * 1000);
  }

  /** Fim de uma volta com o piloto `lead` segundos à frente (negativo: atrás): aperta ou alivia. */
  adapt(lead: number) {
    this.demand = clamp(lead / CATCH_UP_LAPS, -DEMAND_LIMIT, DEMAND_LIMIT);
  }

  /** De 0 a 1: quanto o piloto costuma sair da pista perto deste ponto. */
  troubleAt(meters: number) {
    const count = this.trouble.length, bin = Math.floor(meters / BIN_METERS);
    return Math.max(...[-1, 0, 1].map((step) => this.trouble[(bin + step + count) % count]));
  }

  learn(lap: LapSummary) {
    this.laps = [...this.laps, rateLap(lap, this.line, this.spacing)].slice(-MEMORY);
    const wide = this.trouble.map(() => 0);
    for (const { meters, side } of lap.bins) {
      const bin = Math.floor(meters / BIN_METERS);
      if (bin < wide.length && Math.abs(side) > 100) wide[bin] = 1;
    }
    this.trouble = this.trouble.map((value, i) => Number((value + (wide[i] - value) * TROUBLE_WEIGHT).toFixed(3)));
    this.save();
  }

  save() {
    try {
      const profile: StoredProfile = { laps: this.laps, trouble: this.trouble, trim: this.trim, demand: this.demand };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Sem salvar: o que foi aprendido vale só nesta visita.
    }
  }
}
