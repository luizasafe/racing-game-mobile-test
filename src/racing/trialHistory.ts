// As voltas da tomada de tempo, guardadas só neste aparelho, uma lista por pista.

import { trackKey } from '../tracks/trackConfigs';

export interface TrialLap {
  ms: number;
  /** Quando terminou, em ms desde 1970. */
  at: number;
  wet: boolean;
  /** Tempo do amigo na mesma tomada. */
  friendMs?: number;
}

const STORAGE_KEY = 'racing-lab-time-trial-v1';
const KEPT = 20;

const isLap = (lap: Partial<TrialLap> | null): lap is TrialLap =>
  !!lap && Number.isFinite(lap.ms) && Number.isFinite(lap.at) && typeof lap.wet === 'boolean'
  && (lap.friendMs === undefined || Number.isFinite(lap.friendMs));

export class TrialHistory {
  /** Da mais nova para a mais antiga. */
  private laps: TrialLap[] = [];
  /** Recorde no seco e na chuva: continua valendo depois que a volta sai da lista. */
  private best: { dry: number | null; rain: number | null } = { dry: null, rain: null };

  constructor() {
    try {
      const stored = JSON.parse(localStorage.getItem(trackKey(STORAGE_KEY)) ?? 'null');
      if (Array.isArray(stored?.laps)) this.laps = stored.laps.filter(isLap).slice(0, KEPT);
      for (const key of ['dry', 'rain'] as const) if (Number.isFinite(stored?.best?.[key])) this.best[key] = stored.best[key];
    } catch { /* armazenamento bloqueado ou estragado: começa vazio */ }
  }

  get recent(): readonly TrialLap[] {
    return this.laps;
  }

  bestMs(wet: boolean) {
    return this.best[wet ? 'rain' : 'dry'];
  }

  /** Guarda a volta. Devolve o recorde que valia antes dela. */
  add(ms: number, wet: boolean): number | null {
    const before = this.bestMs(wet);
    this.laps = [{ ms, at: Date.now(), wet }, ...this.laps].slice(0, KEPT);
    if (before === null || ms < before) this.best[wet ? 'rain' : 'dry'] = ms;
    this.save();
    return before;
  }

  /** O amigo terminou a mesma tomada da última volta guardada. */
  setFriend(ms: number) {
    if (!this.laps[0] || this.laps[0].friendMs === ms) return;
    this.laps[0].friendMs = ms;
    this.save();
  }

  private save() {
    try {
      localStorage.setItem(trackKey(STORAGE_KEY), JSON.stringify({ laps: this.laps, best: this.best }));
    } catch { /* vale só nesta visita */ }
  }
}
