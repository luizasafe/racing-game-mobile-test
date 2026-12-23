import { carLimits } from '../physics/Gt3Vehicle';
import type { CarLimits } from './racingLine';

/** Folga para o jogador: frear na primeira seta vermelha ainda dá certo. */
const CORNER_MARGIN = 0.87;
const BRAKE_MARGIN = 0.85;

/** Limites do GT3, lidos da própria física do carro. */
export const GUIDE_LIMITS: CarLimits = {
  topSpeed: carLimits.topSpeed,
  lateralAccel: (speed) => carLimits.cornering(speed) * CORNER_MARGIN,
  brakeDecel: (speed) => carLimits.braking(speed) * BRAKE_MARGIN,
};
