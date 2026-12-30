// O que muda de uma pista para outra: setores, radar, ritmo dos adversários e cenário.
// Este arquivo só tem dados. O traçado fica no arquivo de cada pista e a montagem em `Track.ts`.

export type TrackId = 'interlagos' | 'monza';
/** Força do piloto e o tempo dele, em segundos, em cada setor. */
export type PaceTable = ReadonlyArray<readonly [strength: number, ...seconds: number[]]>;

export interface TrackConfig {
  id: TrackId;
  name: string;
  /** Metro em que cada setor começa; o primeiro é a linha. Sempre três. */
  sectorStarts: readonly number[];
  /** Metro do radar de velocidade, no fim da reta principal. */
  speedTrap: number;
  /** Trechos retos em que o engenheiro pode falar, em metros. A primeira fala é sempre no primeiro. */
  radioZones: ReadonlyArray<[from: number, to: number]>;
  gateHalfWidth: number;
  /** Medidos em simulação: se o carro ou o traçado mudarem, é preciso medir de novo. */
  pace: {
    /** De 0 a 1: quanto do controle de volante do muito difícil todos os níveis têm. Sem ele, saem nas chicanes fechadas. */
    steadiness: number;
    /** Volta média de cada nível fixo, em ms. */
    levels: { easy: number; medium: number; hard: number; expert: number };
    /** Ritmo do adversário adaptativo antes de o jogador mostrar o dele, em ms. */
    firstLap: number;
    /** Tempo de cada setor para cada força do piloto; ver `SectorProfile.ts`. */
    sectors: { dry: PaceTable; wet: PaceTable };
    /** Metro do ponto mais lento de cada curva e quanto da aderência o muito difícil usa ali. */
    expertCorners: ReadonlyArray<[meters: number, grip: number]>;
    /** Quanto a volta demora com cada carro de Novatos, em relação ao GT3. */
    hatches: { trovao: number; solenne: number; bravor: number; agata: number; faisca: number };
  };
  scenery: {
    /** Lado dos boxes na reta: 1 é a esquerda. As arquibancadas ficam em frente. */
    pitSide: 1 | -1;
    /** Módulos de arquibancada, em metros, em dois grupos: a reta e outro trecho. */
    stands: readonly [main: readonly number[], other: readonly number[]];
    /** Trechos com alambrado diante delas, em metros; negativo é antes da linha. */
    fences: ReadonlyArray<[from: number, to: number]>;
    /** Curva com raio menor que este, depois de uma reta, ganha placas de distância, em metros. */
    brakingRadius: number;
    trees: { count: number; spread: number };
    /** Mata fechando o horizonte (`Forest.ts`). */
    forest: boolean;
  };
}

export const TRACK_CONFIGS: Record<TrackId, TrackConfig> = {
  interlagos: {
    id: 'interlagos',
    name: 'Interlagos',
    // A linha, o meio da Reta Oposta e a chegada da Junção.
    sectorStarts: [0, 1000, 3130],
    speedTrap: 130,
    // O começo da Reta Oposta e a subida dos boxes.
    radioZones: [[780, 1000], [3725, 4050]],
    gateHalfWidth: 12,
    pace: {
      steadiness: 0,
      levels: { easy: 122000, medium: 114000, hard: 108000, expert: 97500 },
      // A melhor volta que o Asafe mandou em 23/12/2026.
      firstLap: 110134,
      sectors: {
        dry: [
          [0.7, 28.94, 72.62, 26.62], [0.8, 26.57, 65.55, 24.92], [0.9, 24.77, 59.98, 23.82], [1, 23.31, 56.38, 23.3],
          [1.25, 22.87, 54.83, 22.98], [1.5, 22.53, 53.88, 22.83], [1.75, 22.27, 53.12, 22.7], [2, 22.03, 52.65, 22.55],
        ],
        wet: [
          [0.7, 34.8, 88.25, 31.68], [0.8, 31.62, 78.97, 29.53], [0.9, 29.39, 72.5, 27.95], [1, 27.51, 67.45, 26.83],
          [1.25, 27.2, 66.07, 26.58], [1.5, 26.99, 65.53, 26.42], [1.75, 26.8, 64.8, 26.28], [2, 26.62, 64.17, 26.17],
        ],
      },
      expertCorners: [
        [374, 0.96], [466, 1.31], [631, 1.035], [1419, 1.16], [1616, 1.065], [2028, 1.3], [2162, 1.095],
        [2324, 1.13], [2456, 1.125], [2777, 1.03], [2915, 1.03], [3011, 1.11], [3265, 1.19],
      ],
      hatches: { trovao: 1.31, solenne: 1.34, bravor: 1.28, agata: 1.28, faisca: 1.36 },
    },
    scenery: {
      pitSide: 1,
      // As da reta, na posição real, e as da Reta Oposta.
      stands: [[-56, -28, 0, 28, 62, 90, 118, 146, 174, 202, 230, 258], [760, 788, 816, 844]],
      fences: [[-130, 330], [735, 880]],
      brakingRadius: 45,
      trees: { count: 900, spread: 210 },
      forest: false,
    },
  },
  monza: {
    id: 'monza',
    name: 'Monza',
    // A linha, a chegada da Variante della Roggia e o fim da reta do Serraglio.
    sectorStarts: [0, 1600, 3400],
    speedTrap: 400,
    // As retas do Serraglio e dos boxes.
    radioZones: [[2700, 3050], [5200, 5500]],
    gateHalfWidth: 14,
    pace: {
      steadiness: 1,
      levels: { easy: 128600, medium: 121500, hard: 117800, expert: 110400 },
      firstLap: 119500,
      sectors: {
        dry: [
          [0.7, 34.65, 47.47, 54.07], [0.8, 32.93, 44.37, 50.86], [0.9, 31.62, 41.98, 48.43], [1, 30.83, 40, 46.47],
          [1.25, 30.4, 39.12, 45.57], [1.5, 30.03, 38.37, 44.75], [1.75, 29.75, 37.73, 44.07], [2, 29.57, 37.28, 43.52],
        ],
        wet: [
          [0.7, 41.03, 56.25, 63.05], [0.8, 38.63, 52.07, 58.65], [0.9, 36.68, 48.78, 55.3], [1, 35.07, 46.13, 52.68],
          [1.25, 34.35, 45.38, 51.95], [1.5, 34.02, 44.72, 51.32], [1.75, 33.7, 44.07, 50.72], [2, 33.42, 43.5, 50.25],
        ],
      },
      expertCorners: [
        [664, 1.57], [1830, 1.7], [1880, 1.42], [2231, 1.07], [2568, 1.25], [3637, 1.49], [3723, 1.01], [3827, 1.59], [4906, 1.05],
      ],
      hatches: { trovao: 1.48, solenne: 1.5, bravor: 1.41, agata: 1.44, faisca: 1.51 },
    },
    scenery: {
      pitSide: -1,
      // Em frente aos boxes e antes da Parabolica.
      stands: [[-140, -112, -84, -56, -28, 0, 28, 62, 90, 118, 146, 174], [4620, 4648, 4676, 4704]],
      fences: [[-180, 220], [4595, 4730]],
      brakingRadius: 70,
      // O autódromo fica dentro de um parque: mata perto da pista.
      trees: { count: 1500, spread: 85 },
      forest: true,
    },
  },
};

export const isTrackId = (id: string | null): id is TrackId => id !== null && Object.hasOwn(TRACK_CONFIGS, id);

/** A pista carregada. Só há uma por vez: trocar de pista recarrega o jogo. */
export let TRACK = TRACK_CONFIGS.interlagos;
export const useTrackConfig = (id: TrackId) => { TRACK = TRACK_CONFIGS[id]; };

/** Complemento das chaves salvas que já existiam antes da segunda pista: em Interlagos elas não mudam. */
export const trackKey = (key: string) => (TRACK.id === 'interlagos' ? key : `${key}-${TRACK.id}`);
