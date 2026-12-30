// O que muda de uma pista para outra: setores, radar, ritmo dos adversários e cenário.
// Este arquivo só tem dados. O traçado fica no arquivo de cada pista e a montagem em `Track.ts`.

export type TrackId = 'interlagos' | 'monza' | 'nurburgring' | 'spa';
/** Força do piloto e o tempo dele, em segundos, em cada setor. */
export type PaceTable = ReadonlyArray<readonly [strength: number, ...seconds: number[]]>;

export interface Runoff {
  side: 1 | -1;
  from: number;
  to: number;
  /** Metros de asfalto a partir da borda da pista. */
  paved: number;
  /** Metros da borda da pista até o muro. */
  width: number;
  flag?: boolean;
}

export interface TrackConfig {
  id: TrackId;
  /** Nome da pista nas chaves salvas. Muda quando o traçado muda, para os recordes antigos não valerem. */
  recordId: string;
  /** Entra no nome dos melhores setores salvos: muda quando as divisas mudam. */
  sectorsId: string;
  name: string;
  /** Metro em que cada setor começa; o primeiro é a linha. Sempre três. */
  sectorStarts: readonly number[];
  /** Metro do radar de velocidade, no fim da reta principal. */
  speedTrap: number;
  /** Trechos retos em que o engenheiro pode falar, em metros. A primeira fala é sempre no primeiro. */
  radioZones: ReadonlyArray<[from: number, to: number]>;
  gateHalfWidth: number;
  /** Volta rápida: metros antes da linha em que o carro aparece já embalado; tem de ser na reta. */
  runUp: number;
  /** Velocidade com que ele aparece ali, em km/h; sem ela, 170. */
  runUpSpeed?: number;
  /** Medidos em simulação: se o carro ou o traçado mudarem, é preciso medir de novo. */
  pace: {
    /** De 0 a 1: quanto do controle de volante do muito difícil todos os níveis têm. Sem ele, saem nas curvas mais fechadas. */
    steadiness: number;
    /** Curvas fechadas e muito largas: o traçado ideal conta a distância entre os pontos (`racingLine.ts`). */
    wideCorners?: boolean;
    /** Relevo forte: a velocidade ideal conta o peso a mais nas compressões e a menos nas cristas. */
    relief?: boolean;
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
    /** Lado dos boxes na reta: 1 é a esquerda. */
    pitSide: 1 | -1;
    /** Trecho dos boxes, em metros. Aqui e abaixo, negativo é antes da linha. */
    pits: readonly [from: number, to: number];
    /** Um segundo prédio de boxes, do mesmo lado, em outro trecho. */
    oldPits?: readonly [from: number, to: number];
    /** Passarelas que cruzam a pista, em metros. */
    footbridges: readonly number[];
    /** Metro em que o oval antigo passa por cima da pista, ou `null`. */
    ovalBridge: number | null;
    /** Do asfalto ao muro, em metros: nas retas e no lado de fora das curvas. */
    runoff: readonly [straight: number, corner: number];
    /**
     * Áreas de escape medidas: metros de asfalto a partir da borda da pista, depois brita até `width`,
     * onde fica o muro. Com esta lista, só há brita nelas. `flag` pinta o asfalto com as cores da Bélgica.
     */
    runoffs?: readonly Runoff[];
    /** As duas cores das zebras; sem elas, vermelho e branco. */
    kerbs?: readonly [string, string];
    /** Mata de coníferas, como nas Ardenas. */
    conifers?: boolean;
    /** Módulos de arquibancada, em metros. Cada grupo só é desenhado quando está à vista. */
    stands: ReadonlyArray<{ side: 1 | -1; at: readonly number[] }>;
    /** Trechos com alambrado diante delas, em metros. */
    fences: ReadonlyArray<[side: 1 | -1, from: number, to: number]>;
    /** Trechos sem árvores a menos de `radius` metros da pista. */
    clearings: ReadonlyArray<[from: number, to: number, radius: number]>;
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
    recordId: 'interlagos',
    sectorsId: '-2',
    name: 'Interlagos',
    // A linha e os dois pontos de cronometragem de verdade: antes da Descida do Lago e antes da Junção.
    sectorStarts: [0, 1210, 3140],
    speedTrap: 130,
    // O começo da Reta Oposta e a subida dos boxes.
    radioZones: [[780, 1000], [3725, 4050]],
    gateHalfWidth: 12,
    runUp: 540,
    pace: {
      steadiness: 1,
      levels: { easy: 120900, medium: 111200, hard: 104800, expert: 98100 },
      // A melhor volta que o Asafe mandou em 23/12/2026.
      firstLap: 110134,
      sectors: {
        dry: [
          [0.7, 32.88, 72.07, 26.85], [0.8, 30.29, 64.76, 25.21], [0.9, 28.22, 59.22, 23.93], [1, 26.58, 54.79, 23.11],
          [1.25, 26.05, 53.24, 22.87], [1.5, 25.57, 52.05, 22.67], [1.75, 25.25, 51.17, 22.47], [2, 25.18, 50.59, 22.37],
        ],
        wet: [
          [0.7, 39.47, 87.75, 31.84], [0.8, 36.07, 78.53, 29.78], [0.9, 33.33, 71.57, 28.23], [1, 31.18, 66.11, 27.04],
          [1.25, 30.77, 64.98, 26.87], [1.5, 30.4, 64.08, 26.68], [1.75, 30.17, 63.26, 26.48], [2, 29.97, 62.55, 26.37],
        ],
      },
      expertCorners: [
        [367, 1.05], [452, 1.77], [556, 1.03], [1424, 1.15], [1600, 1.03], [2014, 1.67], [2149, 1.15], [2323, 1.27],
        [2428, 1.19], [2506, 1.03], [2741, 1.15], [2924, 1.03], [3002, 1.19], [3251, 1.35], [3663, 0.95],
      ],
      hatches: { trovao: 1.31, solenne: 1.34, bravor: 1.28, agata: 1.28, faisca: 1.36 },
    },
    scenery: {
      pitSide: 1,
      pits: [4, 288],
      footbridges: [300],
      ovalBridge: null,
      runoff: [7, 17],
      // As da reta, na posição real, e as da Reta Oposta.
      stands: [
        { side: -1, at: [-56, -28, 0, 28, 62, 90, 118, 146, 174, 202, 230, 258] },
        { side: -1, at: [760, 788, 816, 844] },
      ],
      fences: [[-1, -130, 330], [-1, 735, 880]],
      clearings: [[0, 298, 75], [740, 865, 42]],
      brakingRadius: 45,
      trees: { count: 900, spread: 210 },
      forest: false,
    },
  },
  monza: {
    id: 'monza',
    recordId: 'monza-2',
    sectorsId: '',
    name: 'Monza',
    // A linha e os dois pontos de cronometragem de verdade: antes da Roggia e antes da Ascari.
    sectorStarts: [0, 1600, 3420],
    speedTrap: 370,
    // As retas do Serraglio e dos boxes.
    radioZones: [[2700, 3050], [5200, 5500]],
    gateHalfWidth: 14,
    runUp: 540,
    pace: {
      steadiness: 1,
      levels: { easy: 130000, medium: 123500, hard: 118800, expert: 111500 },
      firstLap: 121000,
      sectors: {
        dry: [
          [0.7, 35.12, 48.62, 53.8], [0.8, 33.37, 45.43, 50.66], [0.9, 32.23, 42.96, 48.3], [1, 31.37, 40.97, 46.37],
          [1.25, 30.98, 39.97, 45.25], [1.5, 30.67, 39.13, 44.27], [1.75, 30.43, 38.45, 43.48], [2, 30.32, 38.02, 43.15],
        ],
        wet: [
          [0.7, 41.67, 57.77, 62.81], [0.8, 39.12, 53.46, 58.49], [0.9, 37.1, 50.05, 55.22], [1, 35.45, 47.33, 52.58],
          [1.25, 35.03, 46.42, 51.61], [1.5, 34.75, 45.57, 50.73], [1.75, 34.49, 44.92, 49.95], [2, 34.37, 44.5, 49.38],
        ],
      },
      expertCorners: [
        [624, 1.43], [1837, 1.75], [1879, 1.51], [2237, 1.13], [2573, 1.35], [3645, 1.67], [3755, 1.11], [3833, 1.8], [4918, 1.11],
      ],
      hatches: { trovao: 1.47, solenne: 1.49, bravor: 1.4, agata: 1.43, faisca: 1.5 },
    },
    scenery: {
      pitSide: -1,
      pits: [-301, 35],
      footbridges: [4127, 4420],
      ovalBridge: 3294,
      runoff: [7, 24],
      // Nas posições das de verdade: Central, Laterais e Piscina; Vedano; Alta Velocidade e Prima
      // Variante; Roggia; Ascari; e a Parabolica, por fora e por dentro.
      stands: [
        { side: 1, at: [-256, -228, -200, -172, -144, -116, -88, -60, -26, 2, 30, 62, 90, 118, 164, 192, 220] },
        { side: 1, at: [-502, -474, -446, -418, -390] },
        { side: -1, at: [73, 101, 366, 394, 422, 462, 490, 518] },
        { side: 1, at: [382, 410, 700, 728, 756, 784, 812] },
        { side: -1, at: [1977] },
        { side: -1, at: [3634, 3836, 3864, 3982, 4010, 4044, 4075] },
        { side: 1, at: [4572, 4600, 4650, 4678, 4709, 4750, 4790, 4832, 4860] },
        { side: -1, at: [5253, 5281, 5319] },
      ],
      fences: [
        [1, -520, 240], [1, 365, 430], [1, 680, 830], [-1, 55, 120], [-1, 350, 535], [-1, 1960, 1995],
        [-1, 3615, 3655], [-1, 3820, 3880], [-1, 3965, 4092], [1, 4555, 4880], [-1, 5235, 5335],
      ],
      clearings: [
        [-520, 240, 75], [350, 535, 45], [680, 830, 45], [1960, 1995, 42], [3275, 3313, 30],
        [3615, 3655, 42], [3820, 3880, 42], [3965, 4092, 42], [4555, 4880, 42], [5235, 5335, 42],
      ],
      brakingRadius: 70,
      // O autódromo fica dentro de um parque: mata perto da pista.
      trees: { count: 1500, spread: 85 },
      forest: true,
    },
  },
  nurburgring: {
    id: 'nurburgring',
    recordId: 'nurburgring',
    sectorsId: '',
    name: 'Nürburgring',
    // A linha e os dois pontos de cronometragem de verdade: na descida para a Dunlop e antes da curva Kumho.
    sectorStarts: [0, 1315, 3538],
    // O radar de verdade: no fim da reta oposta, antes da chicane NGK.
    speedTrap: 4075,
    // A reta oposta e a dos boxes.
    radioZones: [[3600, 3900], [4780, 5080]],
    gateHalfWidth: 14,
    runUp: 400,
    pace: {
      steadiness: 1,
      wideCorners: true,
      levels: { easy: 149900, medium: 138300, hard: 130400, expert: 124000 },
      firstLap: 134500,
      sectors: {
        dry: [
          [0.7, 46.68, 72.78, 44.7], [0.8, 42.22, 65.87, 41.23], [0.9, 39.16, 60.7, 38.62], [1, 36.5, 56.78, 36.73],
          [1.25, 35.88, 55.66, 36.29], [1.5, 35.34, 54.94, 35.91], [1.75, 34.93, 54.23, 35.58], [2, 34.7, 53.88, 35.4],
        ],
        wet: [
          [0.7, 56.6, 87.98, 53.07], [0.8, 50.92, 79.04, 48.57], [0.9, 46.75, 72.46, 45.37], [1, 43.82, 67.54, 42.97],
          [1.25, 43.28, 67.17, 42.52], [1.5, 42.77, 66.47, 42.07], [1.75, 42.38, 65.88, 41.7], [2, 42.03, 65.37, 41.45],
        ],
      },
      expertCorners: [
        [394, 1.28], [560, 1.03], [838, 1.23], [950, 1.27], [1452, 1.27], [1604, 0.99], [2194, 1.03], [2631, 1.19],
        [2733, 0.95], [3175, 1.19], [3391, 1.07], [4275, 1.27], [4627, 1.03],
      ],
      hatches: { trovao: 1.4, solenne: 1.42, bravor: 1.35, agata: 1.38, faisca: 1.43 },
    },
    scenery: {
      pitSide: -1,
      pits: [-192, 39],
      footbridges: [4949],
      ovalBridge: null,
      runoff: [8, 24],
      // Nas posições das de verdade: BMW, T4, T4a, T5a, T5b, T6, T7, T8 (Dunlop), T9, T10a e T10b.
      stands: [
        { side: 1, at: [-228, -170, -142, -114, -86, -58] },
        { side: 1, at: [-30, -2, 26, 54, 82, 110, 138, 166] },
        { side: 1, at: [262, 290, 318, 346] },
        { side: 1, at: [1122, 1150] },
        { side: 1, at: [1282, 1310, 1338, 1366] },
        { side: 1, at: [1559, 1577, 1595, 1613, 1637, 1665, 1693, 1721, 1749, 1777] },
        { side: 1, at: [1848, 1876, 1904, 1932, 1960, 1988, 2016, 2064, 2092, 2120] },
        { side: 1, at: [2198, 2210, 2222, 2234] },
        { side: 1, at: [2392, 2420, 2448, 2476] },
        { side: 1, at: [2606, 2642, 2676, 2708, 2738, 2764, 2790] },
        { side: 1, at: [2862, 2890, 2918, 2946, 2974, 3002] },
      ],
      fences: [
        [1, -245, 185], [1, 245, 365], [1, 1105, 1168], [1, 1265, 1385], [1, 1545, 1795], [1, 1830, 2140],
        [1, 2375, 2495], [1, 2590, 2810], [1, 2845, 3020],
      ],
      clearings: [
        [-280, 200, 75], [245, 370, 45], [1105, 1168, 42], [1265, 1385, 42], [1540, 1795, 45], [1830, 2140, 42],
        [2185, 2250, 55], [2375, 2495, 42], [2590, 2810, 42], [2845, 3020, 42],
      ],
      brakingRadius: 60,
      trees: { count: 1300, spread: 160 },
      forest: true,
    },
  },
  spa: {
    id: 'spa',
    recordId: 'spa',
    sectorsId: '',
    name: 'Spa-Francorchamps',
    // A linha e os dois pontos de cronometragem de verdade: no fim da reta Kemmel e depois de Stavelot.
    sectorStarts: [0, 2128, 4948],
    // No fim da reta Kemmel, antes da freada de Les Combes.
    speedTrap: 2110,
    // A reta Kemmel e a subida de Stavelot para Blanchimont.
    radioZones: [[1420, 1800], [5300, 5620]],
    gateHalfWidth: 14,
    runUp: 270,
    // A saída da chicane fica logo antes: dali não dá para vir mais rápido.
    runUpSpeed: 130,
    pace: {
      steadiness: 1,
      wideCorners: true,
      relief: true,
      levels: { easy: 174800, medium: 162600, hard: 154300, expert: 144800 },
      firstLap: 158000,
      sectors: {
        dry: [
          [0.7, 45.42, 92.35, 50.38], [0.8, 43.13, 83.18, 47.22], [0.9, 41.39, 76.27, 44.72], [1, 40.27, 71.09, 42.68],
          [1.25, 39.8, 69.3, 41.9], [1.5, 39.28, 67.94, 41.15], [1.75, 38.85, 66.67, 40.5], [2, 38.65, 65.75, 40.34],
        ],
        wet: [
          [0.7, 52.52, 111.85, 60.73], [0.8, 49.5, 100.17, 55.85], [0.9, 47.15, 91.52, 52.23], [1, 45.37, 84.88, 49.52],
          [1.25, 45, 83.13, 48.96], [1.5, 44.63, 82.07, 48.42], [1.75, 44.33, 81, 47.97], [2, 44.08, 80.11, 47.61],
        ],
      },
      expertCorners: [
        [274, 1.21], [1022, 1.19], [2306, 1.27], [2382, 1.09], [2538, 1.13], [2974, 1.07], [3176, 1.24], [3726, 1.12],
        [3808, 1.59], [4395, 1.19], [4543, 1.09], [4835, 1.23], [5061, 1.12], [6077, 1.15], [6631, 1.55], [6683, 1.19],
      ],
      hatches: { trovao: 1.44, solenne: 1.47, bravor: 1.39, agata: 1.41, faisca: 1.46 },
    },
    scenery: {
      pitSide: -1,
      // Os boxes da F1, e na descida para a Eau Rouge os de endurance.
      pits: [-152, 150],
      oldPits: [560, 868],
      footbridges: [],
      ovalBridge: null,
      runoff: [7, 12],
      runoffs: [
        // La Source.
        { side: 1, from: 200, to: 275, paved: 14, width: 26 },
        { side: 1, from: 275, to: 450, paved: 2, width: 17 },
        // Eau Rouge e Raidillon, com as cores da Bélgica.
        { side: 1, from: 970, to: 1130, paved: 24, width: 24, flag: true },
        { side: -1, from: 1152, to: 1385, paved: 20, width: 20, flag: true },
        // Les Combes e Malmedy.
        { side: 1, from: 2225, to: 2325, paved: 12, width: 24 },
        { side: -1, from: 2335, to: 2560, paved: 2, width: 14 },
        { side: 1, from: 2500, to: 2680, paved: 2, width: 20 },
        // Bruxelles e a curva sem nome.
        { side: 1, from: 2860, to: 3085, paved: 11, width: 25 },
        { side: -1, from: 3165, to: 3290, paved: 3, width: 11 },
        // Pouhon.
        { side: -1, from: 3690, to: 4240, paved: 13, width: 32 },
        // Fagnes.
        { side: 1, from: 4340, to: 4470, paved: 2, width: 26 },
        { side: -1, from: 4480, to: 4660, paved: 1, width: 14 },
        // Stavelot e Paul Frère.
        { side: 1, from: 4820, to: 5200, paved: 6, width: 23 },
        { side: 1, from: 5200, to: 5640, paved: 13, width: 25 },
        // Blanchimont.
        { side: -1, from: 5700, to: 6330, paved: 9, width: 23 },
        // A chicane e a saída para a reta.
        { side: 1, from: 6555, to: 6640, paved: 14, width: 24 },
        { side: -1, from: 6655, to: 6760, paved: 9, width: 9, flag: true },
      ],
      kerbs: ['#b92d2e', '#e0b428'],
      conifers: true,
      // Nas posições das de verdade: F1, La Source, Silver 1, Endurance e Raidillon.
      stands: [
        { side: 1, at: [-112, -84, -56, -28] },
        { side: 1, at: [476, 504, 532, 560] },
        { side: 1, at: [596, 624, 652, 680] },
        { side: 1, at: [1092, 1118, 1144, 1170, 1200, 1230] },
      ],
      fences: [[1, -130, -10], [1, 460, 695], [1, 970, 1245], [-1, 1150, 1385]],
      clearings: [[-160, 160, 75], [230, 300, 60], [460, 880, 60], [1080, 1245, 75]],
      brakingRadius: 60,
      trees: { count: 1900, spread: 150 },
      forest: true,
    },
  },
};

export const isTrackId = (id: string | null): id is TrackId => id !== null && Object.hasOwn(TRACK_CONFIGS, id);

/** A pista carregada. Só há uma por vez: trocar de pista recarrega o jogo. */
export let TRACK = TRACK_CONFIGS.interlagos;
export const useTrackConfig = (id: TrackId) => { TRACK = TRACK_CONFIGS[id]; };

/** Complemento das chaves salvas que já existiam antes da segunda pista: em Interlagos elas não mudam. */
export const trackKey = (key: string) => (TRACK.id === 'interlagos' ? key : `${key}-${TRACK.recordId}`);
