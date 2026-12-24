import type { CarModel } from '../physics/carSpecs';
import type { CarLimits } from './racingLine';

/** Folga para o jogador: frear na primeira seta vermelha ainda dá certo. */
const CORNER_MARGIN = 0.87;
const BRAKE_MARGIN = 0.85;

/** Limites de um carro, lidos da própria física dele. `grip` é a aderência do asfalto: 1 no seco. */
export const guideLimits = ({ limits }: CarModel, grip = 1): CarLimits => ({
  topSpeed: limits.topSpeed,
  lateralAccel: (speed) => limits.cornering(speed, grip) * CORNER_MARGIN,
  brakeDecel: (speed) => limits.braking(speed, grip) * BRAKE_MARGIN,
});
