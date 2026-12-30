import { NURBURGRING_WOODS } from './nurburgringData';
import { SPA_WOODS } from './spaData';
import type { TrackId } from './trackConfigs';

// Os bosques de verdade em volta de uma pista. Onde não são conhecidos, `null`.

interface Woods {
  rings: { x: number; z: number }[][];
  inside(x: number, z: number): boolean;
}

const KNOWN: Partial<Record<TrackId, string>> = { nurburgring: NURBURGRING_WOODS, spa: SPA_WOODS };

export function trackWoods(id: TrackId): Woods | null {
  const known = KNOWN[id];
  if (!known) return null;
  const rings = known.trim().split('\n').map((line) => line.split(' ').map((pair) => {
    const [x, y] = pair.split(',').map(Number);
    // O mapa usa y para o norte; na cena, o norte é -z.
    return { x, z: -y };
  }));
  return {
    rings,
    inside(x, z) {
      let inside = false;
      for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
      }
      return inside;
    },
  };
}
