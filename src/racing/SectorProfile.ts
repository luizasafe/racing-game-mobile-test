import type { Skills } from './RivalDriver';
import { SECTORS } from './SectorClock';

// O que o adversário adaptativo aprende com o jogador: só o melhor tempo dele em
// cada setor, um no seco e outro na chuva. Fica guardado só no aparelho.

type Weather = 'dry' | 'wet';

interface StoredProfile {
  best: Record<Weather, (number | null)[]>;
  /** Correção de cada setor, em ms, para o tempo do adversário bater com o alvo. */
  trim: Record<Weather, number[]>;
}

const STORAGE_KEY = 'racing-lab-sectors-v1';
/** Perfil das versões antigas, que guardava voltas inteiras: serve de ponto de partida. */
const OLD_KEY = 'racing-lab-rival-v1';
/** Sem nada guardado: a melhor volta que o Asafe mandou em 23/12/2026. */
const FIRST_LAP_MS = 110134;
/** Fora da pista por mais tempo que isto, o setor não conta: pode ter cortado caminho. */
const MAX_FLAWED_SECONDS = 1;
/** Quanto da diferença entre o tempo dele e o alvo é corrigido por vez, e os limites, em ms. */
const TRIM = { share: 0.4, step: 500, limit: 2500 };

/**
 * Tempo de cada setor, em segundos, para cada nível de força do piloto, medido em
 * simulação. De 0,7 a 1 é o ritmo da linha de frenagem; de 1 a 2, quanto da folga
 * dela ele dispensa. Se o carro ou a pista mudarem, é preciso medir de novo.
 */
const PACE: Record<Weather, ReadonlyArray<readonly [strength: number, ...seconds: number[]]>> = {
  dry: [
    [0.7, 28.94, 72.62, 26.62], [0.8, 26.57, 65.55, 24.92], [0.9, 24.77, 59.98, 23.82], [1, 23.31, 56.38, 23.3],
    [1.25, 22.87, 54.83, 22.98], [1.5, 22.53, 53.88, 22.83], [1.75, 22.27, 53.12, 22.7], [2, 22.03, 52.65, 22.55],
  ],
  wet: [
    [0.7, 34.8, 88.25, 31.68], [0.8, 31.62, 78.97, 29.53], [0.9, 29.39, 72.5, 27.95], [1, 27.51, 67.45, 26.83],
    [1.25, 27.2, 66.07, 26.58], [1.5, 26.99, 65.53, 26.42], [1.75, 26.8, 64.8, 26.28], [2, 26.62, 64.17, 26.17],
  ],
};
export const STRENGTH = { min: 0.7, max: 2 };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 5000;

/** As falhas dele: quanto mais forte, menos erra a freada. Quase nunca abre demais. */
export function adaptiveSkills(strength: number): Skills {
  const share = (strength - STRENGTH.min) / (STRENGTH.max - STRENGTH.min);
  return { steering: Math.round(90 + 7 * share), braking: Math.round(65 + 32 * share), aggression: Math.round(55 + 35 * share) };
}

/** Força que faz o setor neste tempo. */
function strengthFor(weather: Weather, sector: number, ms: number) {
  const table = PACE[weather], seconds = ms / 1000;
  const next = table.findIndex((row) => row[sector + 1] <= seconds);
  if (next === 0) return STRENGTH.min;
  if (next < 0) return STRENGTH.max;
  const slow = table[next - 1], fast = table[next];
  return slow[0] + (fast[0] - slow[0]) * (slow[sector + 1] - seconds) / (slow[sector + 1] - fast[sector + 1]);
}

function msFor(weather: Weather, sector: number, strength: number) {
  const table = PACE[weather], next = Math.max(1, table.findIndex((row) => row[0] >= strength));
  const slow = table[next - 1], fast = table[next];
  return 1000 * (slow[sector + 1] + (fast[sector + 1] - slow[sector + 1]) * (strength - slow[0]) / (fast[0] - slow[0]));
}

/** Volta inteira de um piloto desta força, em ms, e a força que faz uma volta neste tempo. */
export function lapFor(wet: boolean, strength: number) {
  return sum(Array.from({ length: SECTORS }, (_, i) => msFor(wet ? 'wet' : 'dry', i, strength)));
}
export function strengthForLap(wet: boolean, lapMs: number) {
  let low = STRENGTH.min, high = STRENGTH.max;
  for (let i = 0; i < 20; i++) {
    const middle = (low + high) / 2;
    if (lapFor(wet, middle) > lapMs) low = middle; else high = middle;
  }
  return (low + high) / 2;
}

export class SectorProfile {
  wet = false;
  private readonly best: StoredProfile['best'] = { dry: Array(SECTORS).fill(null), wet: Array(SECTORS).fill(null) };
  private readonly trim: StoredProfile['trim'] = { dry: Array(SECTORS).fill(0), wet: Array(SECTORS).fill(0) };
  /** Alvo no seco enquanto o jogador não fez um setor válido. */
  private readonly first: number[];

  constructor() {
    let lap = FIRST_LAP_MS;
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<StoredProfile> | null;
      for (const weather of ['dry', 'wet'] as const) for (let i = 0; i < SECTORS; i++) {
        const best = stored?.best?.[weather]?.[i], trim = stored?.trim?.[weather]?.[i];
        if (isTime(best)) this.best[weather][i] = best;
        if (typeof trim === 'number' && Number.isFinite(trim)) this.trim[weather][i] = clamp(trim, -TRIM.limit, TRIM.limit);
      }
      const old = JSON.parse(localStorage.getItem(OLD_KEY) ?? 'null') as { laps?: { lapMs: number }[] } | null;
      const laps = (old?.laps ?? []).map(({ lapMs }) => lapMs).filter(isTime);
      if (laps.length) lap = Math.min(...laps);
    } catch {
      // Sem armazenamento (ou dado estragado): segue com o ponto de partida.
    }
    // Reparte a volta entre os setores como um piloto daquele ritmo faria.
    const strength = strengthForLap(false, lap);
    this.first = Array.from({ length: SECTORS }, (_, i) => msFor('dry', i, strength));
  }

  private get weather(): Weather {
    return this.wet ? 'wet' : 'dry';
  }

  /** Melhores tempos do jogador neste tempo (seco ou chuva); nulo onde ainda não há. */
  get bests(): readonly (number | null)[] {
    return this.best[this.weather];
  }

  /** Tempo que o adversário procura fazer no setor. */
  targetMs(sector: number): number {
    const best = this.bests[sector];
    if (best !== null) return Math.max(best, msFor(this.weather, sector, STRENGTH.max));
    const dry = this.best.dry[sector] ?? this.first[sector];
    // Na chuva, até o jogador mostrar o ritmo dele, vale a mesma força do seco.
    return this.wet ? msFor('wet', sector, strengthFor('dry', sector, dry)) : dry;
  }

  get lapMs() {
    return sum(Array.from({ length: SECTORS }, (_, i) => this.targetMs(i)));
  }

  strengthAt(sector: number) {
    return strengthFor(this.weather, sector, this.targetMs(sector) + this.trim[this.weather][sector]);
  }

  /** O jogador terminou um setor. Devolve quanto ele melhorou, em ms; 0 se não foi o melhor. */
  learn(sector: number, ms: number, flawedSeconds: number) {
    const before = this.bests[sector];
    if (flawedSeconds > MAX_FLAWED_SECONDS || !isTime(ms) || (before !== null && ms >= before)) return 0;
    this.best[this.weather][sector] = Math.round(ms);
    this.save();
    return before === null ? 0 : before - ms;
  }

  /** O adversário terminou um setor sem ninguém no caminho: aproxima o tempo dele do alvo. */
  correct(sector: number, ms: number) {
    const trim = this.trim[this.weather], miss = this.targetMs(sector) - ms;
    trim[sector] = Math.round(clamp(trim[sector] + clamp(miss * TRIM.share, -TRIM.step, TRIM.step), -TRIM.limit, TRIM.limit));
    this.save();
  }

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ best: this.best, trim: this.trim } satisfies StoredProfile));
    } catch {
      // Sem salvar: o que foi aprendido vale só nesta visita.
    }
  }
}
