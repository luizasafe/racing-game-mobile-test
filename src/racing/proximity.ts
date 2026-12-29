// Quem está perto do jogador e onde: é o que o radar de carro próximo mostra.

type Vector = { x: number; y: number; z: number };

/** Tamanho aproximado de um carro, em metros: a folga é medida entre as latarias. */
const LENGTH = 4.5;
const WIDTH = 2;
/**
 * Até que folga o radar aparece, em metros. Atrás vale mais, porque não se vê.
 */
const RANGE = { ahead: 10, aside: 8, behind: 16 };
/** Folga em que o aviso fica vermelho (quase encostando) e amarelo. */
const DANGER = 1.2;
const CLOSE = 4;

export interface Nearby {
  /** Metros à frente do jogador (negativo: atrás) e para a direita (negativo: esquerda). */
  ahead: number;
  right: number;
  /** Para onde o outro carro aponta, em relação ao do jogador, em radianos (positivo: virado à direita). */
  turn: number;
  /** De 0 (no limite do alcance) a 1 (encostando). */
  closeness: number;
  level: 'near' | 'close' | 'danger';
}

type Pose = { position: Vector; rotation: Vector & { w: number } };

/** Para onde o carro aponta (o eixo -z dele), deitado no chão. */
function heading({ x, y, z, w }: Pose['rotation']) {
  const fx = -2 * (x * z + w * y), fz = -(1 - 2 * (x * x + y * y));
  const size = Math.hypot(fx, fz) || 1;
  return { x: fx / size, z: fz / size };
}

/** Os carros dentro do alcance, do menos para o mais perto (o mais perto é desenhado por cima). */
export function nearbyCars({ position, rotation }: Pose, others: readonly Pose[]): Nearby[] {
  const f = heading(rotation);
  const found: Nearby[] = [];
  for (const other of others) {
    const dx = other.position.x - position.x, dz = other.position.z - position.z;
    const ahead = dx * f.x + dz * f.z, right = dz * f.x - dx * f.z;
    const along = Math.max(0, Math.abs(ahead) - LENGTH), across = Math.max(0, Math.abs(right) - WIDTH);
    const gap = Math.hypot(along, across);
    // O alcance muda aos poucos de um lado para o outro.
    const front = Math.cos(Math.atan2(right, ahead));
    const range = RANGE.aside + (front > 0 ? (RANGE.ahead - RANGE.aside) : (RANGE.behind - RANGE.aside)) * front * front;
    if (gap >= range) continue;
    const g = heading(other.rotation);
    const turn = Math.atan2(g.z * f.x - g.x * f.z, g.x * f.x + g.z * f.z);
    found.push({ ahead, right, turn, closeness: 1 - gap / range, level: gap < DANGER ? 'danger' : gap < CLOSE ? 'close' : 'near' });
  }
  return found.sort((a, b) => a.closeness - b.closeness);
}
