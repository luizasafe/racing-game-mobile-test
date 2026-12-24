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

/** Distância até o outro carro, para o painel: `gap` em metros, positivo se ele está à frente. */
export function describeGap(gap: number, trackLength: number, playerKmh: number, otherKmh: number) {
  const distance = Math.abs(gap);
  if (distance < 5) return 'lado a lado';
  const place = gap > 0 ? 'à frente' : 'atrás';
  if (distance > trackLength) return `${Math.floor(distance / trackLength)} volta(s) ${place}`;
  // O tempo que quem está atrás leva para chegar onde o outro está.
  const chasing = (gap > 0 ? playerKmh : otherKmh) / 3.6;
  return `${(distance / Math.max(chasing, 20)).toFixed(1).replace('.', ',')} s ${place}`;
}

/** Metros andados desde a linha de largada; no grid, atrás dela, é negativo. */
export function createOdometer(track: Track) {
  const length = track.nodes.length * track.spacing;
  let node = -1, meters: number | null = null, total = 0;
  return {
    reset() { node = -1; meters = null; },
    update(position: { x: number; z: number }) {
      const place = locateOnTrack(track, position, node);
      node = place.index;
      total = meters === null ? around(place.meters, length) : total + around(place.meters - meters, length);
      meters = place.meters;
      return total;
    },
  };
}
