// Quem está perto do jogador e de que lado: é o que o aviso de carro próximo mostra.

type Vector = { x: number; y: number; z: number };

/** Tamanho aproximado de um carro, em metros: a folga é medida entre as latarias. */
const LENGTH = 4.5;
const WIDTH = 2;
/**
 * Até que folga o aviso aparece, em metros. Atrás vale mais, porque não se vê;
 * à frente, só quem está quase encostando.
 */
const RANGE = { ahead: 4, aside: 6, behind: 14 };
/** Folga em que o aviso fica vermelho (quase encostando) e amarelo. */
const DANGER = 1.2;
const CLOSE = 4;

export interface Nearby {
  /** Direção em radianos: 0 é à frente, positivo para a direita, ±π atrás. */
  angle: number;
  /** De 0 (no limite do alcance) a 1 (encostando). */
  closeness: number;
  level: 'near' | 'close' | 'danger';
}

/** Os carros dentro do alcance, do menos para o mais perto (o mais perto é desenhado por cima). */
export function nearbyCars(position: Vector, rotation: Vector & { w: number }, others: readonly { x: number; z: number }[]): Nearby[] {
  const { x: qx, y: qy, z: qz, w } = rotation;
  // Para onde o carro aponta (o eixo -z dele), deitado no chão.
  let fx = -2 * (qx * qz + w * qy), fz = -(1 - 2 * (qx * qx + qy * qy));
  const size = Math.hypot(fx, fz) || 1;
  fx /= size; fz /= size;
  const found: Nearby[] = [];
  for (const other of others) {
    const dx = other.x - position.x, dz = other.z - position.z;
    const ahead = dx * fx + dz * fz, right = dz * fx - dx * fz;
    const along = Math.max(0, Math.abs(ahead) - LENGTH), across = Math.max(0, Math.abs(right) - WIDTH);
    const gap = Math.hypot(along, across);
    const angle = Math.atan2(right, ahead);
    // O alcance muda aos poucos de um lado para o outro.
    const front = Math.cos(angle);
    const range = RANGE.aside + (front > 0 ? (RANGE.ahead - RANGE.aside) : (RANGE.aside - RANGE.behind)) * front * front;
    if (gap >= range) continue;
    found.push({ angle, closeness: 1 - gap / range, level: gap < DANGER ? 'danger' : gap < CLOSE ? 'close' : 'near' });
  }
  return found.sort((a, b) => a.closeness - b.closeness);
}
