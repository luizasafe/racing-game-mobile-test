/** Quanto o chão segura o pneu; 1 é o asfalto seco. */
export interface RoadGrip {
  road: number;
  /** Zebras: a tinta molhada escorrega mais que o asfalto. */
  kerb: number;
  grass: number;
  /** Parte da aderência que o controle de tração deixa o motor usar; o resto segura a traseira. */
  traction: number;
}

export const DRY: RoadGrip = { road: 1, kerb: 1, grass: 1, traction: 0.96 };

/**
 * Pista molhada com pneu de chuva: perto de 70% da aderência do seco, o que
 * deixa a volta perto de 20% mais lenta. Valores estimados.
 */
export const WET: RoadGrip = { road: 0.72, kerb: 0.62, grass: 0.75, traction: 0.7 };
