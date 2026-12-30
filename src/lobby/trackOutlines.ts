import { INTERLAGOS_CENTERLINE } from '../tracks/interlagosData';
import { MONZA_CENTERLINE } from '../tracks/monzaData';
import { NURBURGRING_CENTERLINE } from '../tracks/nurburgringData';
import { SPA_CENTERLINE } from '../tracks/spaData';
import { TRACK_CONFIGS } from '../tracks/trackConfigs';

// Os desenhos do cartão de pista do lobby.

export interface TrackOutline {
  id: string;
  name: string;
  meters: number;
  /** Pontos na tela, em metros, a partir da linha e no sentido da corrida. */
  points: Array<{ x: number; y: number }>;
  /** Onde cada setor começa, em fração da volta. */
  sectors: number[];
}

const length = (points: TrackOutline['points']) => points.reduce((total, point, i) => {
  const next = points[(i + 1) % points.length];
  return total + Math.hypot(next.x - point.x, next.y - point.y);
}, 0);

const pairs = (source: string) => source.trim().split(/\s+/).map((row) => row.split(',').map(Number));

/** Pista que o jogo já tem: o traçado é o mesmo da corrida, deitado. */
function raced(id: keyof typeof TRACK_CONFIGS, source: string, shown?: number): TrackOutline {
  // Leste e norte viram a tela deitada: o lado maior na horizontal.
  const points = pairs(source).map(([east, north]) => ({ x: -north, y: -east }));
  const meters = length(points), { name, sectorStarts } = TRACK_CONFIGS[id];
  return { id, name, meters: shown ?? meters, points, sectors: sectorStarts.map((start) => start / meters) };
}

const OUTLINES = () => [
  raced('interlagos', INTERLAGOS_CENTERLINE, 4295),
  raced('monza', MONZA_CENTERLINE),
  raced('nurburgring', NURBURGRING_CENTERLINE),
  raced('spa', SPA_CENTERLINE, 7004),
];

const LAST = 'racing-lab-lobby-map';

/** Sorteia a pista do cartão, sem repetir a da última vez. */
export function drawOutline(): TrackOutline {
  const last = localStorage.getItem(LAST);
  const choices = OUTLINES().filter((track) => track.id !== last);
  const chosen = choices[Math.floor(Math.random() * choices.length)];
  localStorage.setItem(LAST, chosen.id);
  return chosen;
}
