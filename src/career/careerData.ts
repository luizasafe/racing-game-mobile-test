import type { CarId } from '../physics/carSpecs';
import type { Difficulty } from '../racing/Difficulty';

// Categorias, carros e provas da carreira. Para abrir uma categoria ou um
// carro novo, basta acrescentar aqui.

export type CategoryId = 'novatos' | 'gt3';

export interface CareerEvent {
  id: string;
  name: string;
  level: Difficulty;
  levelName: string;
  rain: boolean;
  laps: number;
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
}

/** Terminar até esta posição abre a próxima prova. */
export const UNLOCK_POSITION = 2;

const events = (category: CategoryId, names: [string, string, string]): CareerEvent[] => [
  { id: `${category}-1`, name: names[0], level: 'easy', levelName: 'Fácil', rain: false, laps: 3 },
  { id: `${category}-2`, name: names[1], level: 'medium', levelName: 'Médio', rain: false, laps: 3 },
  { id: `${category}-3`, name: names[2], level: 'hard', levelName: 'Difícil', rain: true, laps: 3 },
];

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
    events: events('novatos', ['Primeira Largada', 'Prova de Fogo', 'Batismo de Chuva']),
  },
  {
    id: 'gt3', name: 'GT3', about: 'Carros de corrida com V8 e aerodinâmica.',
    cars: [{ id: 'gt3', name: 'GT3 Racing Lab', about: '6.3 V8 · 550 cv · 1.285 kg', style: 'Corrida de verdade, com aerodinâmica e tração traseira.' }],
    events: events('gt3', ['Sprint de Abertura', 'Troféu Interlagos', 'Final na Tempestade']),
  },
];

export const FUTURE_CATEGORIES = ['Club', 'Sport', 'Super Sport'];
