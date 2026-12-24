import { carLimits } from '../physics/Gt3Vehicle';
import type { CarLimits } from './racingLine';

/** Folga para o jogador: frear na primeira seta vermelha ainda dá certo. */
const CORNER_MARGIN = 0.87;
const BRAKE_MARGIN = 0.85;

/** Limites do GT3, lidos da própria física do carro. `grip` é a aderência do asfalto: 1 no seco. */
export const guideLimits = (grip = 1): CarLimits => ({
  topSpeed: carLimits.topSpeed,
  lateralAccel: (speed) => carLimits.cornering(speed, grip) * CORNER_MARGIN,
  brakeDecel: (speed) => carLimits.braking(speed, grip) * BRAKE_MARGIN,
});
