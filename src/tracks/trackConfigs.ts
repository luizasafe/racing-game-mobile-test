// Configurações específicas de cada pista (setores, radar de velocidade).
// Interlagos mantém os valores originais.

export interface TrackConfig {
  id: string;
  name: string;
  /** Metros em que cada setor começa (incluindo 0). */
  sectorStarts: readonly number[];
  /** Metros do radar de velocidade após a linha. */
  speedTrapMeters: number;
  /** Largura da porta para detecção de volta. */
  gateHalfWidth: number;
}

export const TRACK_CONFIGS: Record<string, TrackConfig> = {
  interlagos: {
    id: 'interlagos',
    name: 'Interlagos',
    sectorStarts: [0, 1000, 3130],
    speedTrapMeters: 130,
    gateHalfWidth: 12,
  },
  monza: {
    id: 'monza',
    name: 'Monza',
    // Divisão aproximada em terços para a primeira versão (~5.8 km).
    sectorStarts: [0, 1900, 3800],
    // Fim da reta principal longa.
    speedTrapMeters: 900,
    gateHalfWidth: 14,
  },
};

export const DEFAULT_TRACK_ID = 'interlagos';
export const TRACK_IDS = Object.keys(TRACK_CONFIGS) as (keyof typeof TRACK_CONFIGS)[];
