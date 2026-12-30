import type { CarId } from '../physics/carSpecs';
import type { Difficulty } from '../racing/Difficulty';

// Categorias, carros e provas da carreira. Para abrir uma categoria ou um
// carro novo, basta acrescentar aqui.

export type CategoryId = 'novatos' | 'gt3';

export interface CareerEvent {
  id: string;
  name: string;
  /** Nível do rival; sem ele, a prova é contra o grid de dez carros, que tem níveis próprios. */
  level?: Difficulty;
  /** O que aparece ao lado das voltas: a dificuldade ou o tamanho do grid. */
  about: string;
  rain: boolean;
  laps: number;
  /** O quanto o grid de dez carros já evoluiu: índice de `FIELD_STEPS` em `RivalPack.ts`. */
  step?: number;
}

/** Corridas em sequência, com pontos. Abre quando a última prova da categoria é concluída. */
export interface Championship {
  name: string;
  races: CareerEvent[];
}

export interface CareerCar {
  id: CarId;
  name: string;
  about: string;
  /** Como ele é de dirigir. */
  style: string;
}

export interface Category {
  id: CategoryId;
  name: string;
  about: string;
  cars: CareerCar[];
  events: CareerEvent[];
  /** Terminar até esta posição abre a próxima prova. */
  unlock: number;
  /** Contra quem se corre, para o texto da tela. */
  against: string;
  championship?: Championship;
}

export const CATEGORIES: Category[] = [
  {
    id: 'novatos', name: 'Novatos', about: 'Hatches de rua com tração dianteira.',
    cars: [
      { id: 'trovao', name: 'Trovão GT', about: '2.0 aspirado · 120 cv · 990 kg', style: 'O mais leve. Direto e fácil de entender.' },
      { id: 'solenne', name: 'Solenne', about: '1.6 aspirado · 110 cv · 1.080 kg', style: 'Macio e seguro nas curvas. Bom para começar.' },
      { id: 'bravor', name: 'Bravor RS', about: '2.0 aspirado · 145 cv · 1.160 kg', style: 'O mais forte. Pesado na frente: cuidado ao acelerar cedo.' },
      { id: 'agata', name: 'Ágata SE', about: '1.6 aspirado · 128 cv · 1.080 kg', style: 'Seis marchas curtas e motor que gira alto. O mais ágil.' },
      { id: 'faisca', name: 'Faísca TB', about: '1.0 turbo · 116 cv · 1.120 kg', style: 'Força em baixo giro e marchas longas.' },
    ],
    events: [
      { id: 'novatos-1', name: 'Primeira Largada', level: 'easy', about: 'Fácil', rain: false, laps: 3 },
      { id: 'novatos-2', name: 'Prova de Fogo', level: 'medium', about: 'Médio', rain: false, laps: 3 },
      { id: 'novatos-3', name: 'Batismo de Chuva', level: 'hard', about: 'Difícil', rain: true, laps: 3 },
    ],
    unlock: 2, against: 'contra um rival com o mesmo carro',
  },
  {
    id: 'gt3', name: 'GT3', about: 'Carros de corrida com V8 e aerodinâmica.',
    cars: [
      { id: 'gt3', name: 'GT3 Racing Lab', about: '6.3 V8 · 550 cv · 1.285 kg', style: 'Corrida de verdade, com aerodinâmica e tração traseira.' },
      { id: 'velkaro', name: 'Velkaro GT3', about: '6.3 V8 · 550 cv · 1.285 kg', style: 'A mesma mecânica do GT3 Racing Lab, com outra carroceria.' },
      { id: 'lacerta', name: 'Lacerta GT', about: '6.3 V8 · 550 cv · 1.285 kg', style: 'Facetado, em verde-ácido e carbono, com a mesma mecânica do GT3 Racing Lab.' },
      { id: 'carmim', name: 'Carmim GT', about: '6.3 V8 · 550 cv · 1.285 kg', style: 'Curvo e baixo, em carmim com faixas prateadas, com a mesma mecânica do GT3 Racing Lab.' },
    ],
    events: [
      { id: 'gt3-1', name: 'Sprint de Abertura', about: '10 carros', rain: false, laps: 3 },
      { id: 'gt3-2', name: 'Troféu Interlagos', about: '10 carros', rain: false, laps: 5, step: 1 },
      { id: 'gt3-3', name: 'Final na Tempestade', about: '10 carros', rain: true, laps: 3, step: 2 },
    ],
    unlock: 5, against: 'contra nove pilotos de GT3, largando em último',
    championship: {
      name: 'Campeonato GT3',
      races: [
        { id: 'gt3-c1', name: 'Abertura', about: 'Corrida curta', rain: false, laps: 3, step: 3 },
        { id: 'gt3-c2', name: 'Longa Distância', about: 'Rivais mais fortes', rain: false, laps: 6, step: 4 },
        { id: 'gt3-c3', name: 'Sob Chuva', about: 'Mais fortes ainda', rain: true, laps: 4, step: 5 },
        { id: 'gt3-c4', name: 'Decisão', about: 'Todos no limite', rain: false, laps: 5, step: 6 },
      ],
    },
  },
];

export const FUTURE_CATEGORIES = ['Club', 'Sport', 'Super Sport'];
