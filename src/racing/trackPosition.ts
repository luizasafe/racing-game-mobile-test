import type { Track } from '../tracks/Track';

/** Onde um carro está na pista. `near` é o índice da última busca, ou -1. */
export function locateOnTrack({ nodes, spacing }: Track, position: { x: number; z: number }, near: number) {
  const count = nodes.length;
  let best = -1, bestDistance = Infinity;
  const test = (i: number) => {
    const distance = (nodes[i].x - position.x) ** 2 + (nodes[i].z - position.z) ** 2;
    if (distance < bestDistance) { bestDistance = distance; best = i; }
  };
  if (near >= 0) for (let k = -30; k <= 30; k++) test((near + k + count) % count);
  if (bestDistance > 30 * 30) for (let i = 0; i < count; i++) test(i);
  const node = nodes[best];
  const along = (position.x - node.x) * node.tx + (position.z - node.z) * node.tz;
  const length = count * spacing;
  return {
    index: best,
    meters: (best * spacing + along + length) % length,
    lateral: (position.x - node.x) * node.tz - (position.z - node.z) * node.tx,
  };
}

/** Diferença entre dois pontos da volta, de -metade a +metade do comprimento. */
export const around = (meters: number, length: number) => ((meters + length * 1.5) % length) - length / 2;

/** Metros andados desde a linha de largada; no grid, atrás dela, é negativo. */
export function createOdometer(track: Track) {
  const length = track.nodes.length * track.spacing;
  let node = -1, meters: number | null = null, total = 0;
  return {
    reset() { node = -1; meters = null; },
    /** Para o flashback. */
    remember() {
      const saved = { node, meters, total };
      return () => { ({ node, meters, total } = saved); };
    },
    update(position: { x: number; z: number }) {
      const place = locateOnTrack(track, position, node);
      node = place.index;
      total = meters === null ? around(place.meters, length) : total + around(place.meters - meters, length);
      meters = place.meters;
      return total;
    },
  };
}
