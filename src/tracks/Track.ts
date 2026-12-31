import type { TrackGate } from '../racing/LapTimer';
import { INTERLAGOS_CENTERLINE } from './interlagosData';
import { MONZA_CENTERLINE } from './monzaData';
import { NURBURGRING_CENTERLINE } from './nurburgringData';
import { SPA_CENTERLINE } from './spaData';
import { TRACK, useTrackConfig, type Runoff, type TrackId } from './trackConfigs';

export interface TrackNode {
  x: number;
  /** Altura do asfalto, no centro. */
  y: number;
  z: number;
  /** Direção da pilotagem (unitária). */
  tx: number;
  tz: number;
  /** Meia largura do asfalto para cada lado. */
  left: number;
  right: number;
  /** Inclinação lateral do asfalto, em metros por metro: positiva com o lado esquerdo mais alto. */
  bank: number;
  /** Subida (positiva) ou descida, em metros por metro. */
  grade: number;
  /** Curvatura em 1/m: positiva para a esquerda. */
  curvature: number;
  /** Distância do centro até o muro de cada lado. */
  wallLeft: number;
  wallRight: number;
  /** Áreas de escape medidas de cada lado, nas pistas que as têm. */
  escapeLeft?: Runoff;
  escapeRight?: Runoff;
}

export interface WallSegment {
  x: number;
  y: number;
  z: number;
  halfLength: number;
  angleY: number;
}

/** Lugar onde pôr um carro, com a rampa e a inclinação lateral do chão. */
export interface Spot { x: number; y: number; z: number; yaw: number; pitch: number; roll?: number }

export interface Track {
  id: TrackId;
  nodes: TrackNode[];
  /** Distância média entre nós, em metros. */
  spacing: number;
  roadVertices: number[];
  roadIndices: number[];
  /** Grama e brita entre o asfalto e os muros. */
  vergeVertices: number[];
  vergeIndices: number[];
  walls: WallSegment[];
  finish: TrackGate;
  checkpoints: TrackGate[];
  gateHalfWidth: number;
  spawn: Spot;
  /** Abaixo desta altura o carro saiu do mundo. */
  floor: number;
}

export const WALL_THICKNESS = 0.6;
export const ROAD_LIFT = 0.02;
const CORNER_CURVATURE = 1 / 130;

const wrap = (index: number, length: number) => ((index % length) + length) % length;

/** Ponto a uma distância lateral do centro: positiva para a esquerda. */
export function offsetPoint(node: TrackNode, distance: number) {
  return { x: node.x + node.tz * distance, z: node.z - node.tx * distance };
}

/** Altura do chão a uma distância lateral do centro: o asfalto inclina, e dali até o muro o chão é plano. */
export function groundY(node: TrackNode, distance: number) {
  return node.y + node.bank * Math.max(-node.right, Math.min(node.left, distance));
}

/** Lugar na pista a uma distância lateral do centro, já apoiado no chão e virado para a frente. */
export function spotOn(node: TrackNode, distance: number): Spot {
  return {
    ...offsetPoint(node, distance), y: groundY(node, distance),
    yaw: Math.atan2(-node.tx, -node.tz), pitch: Math.atan(node.grade), roll: -Math.atan(node.bank),
  };
}

function parseCenterline(source: string) {
  return source.trim().split(/\s+/).map((row) => {
    // A inclinação lateral (%) só existe nas pistas em que foi medida.
    const [x, y, right, left, height, bank = 0] = row.split(',').map(Number);
    // O mapa usa y para o norte; na cena, o norte é -z.
    return { x, y: height, z: -y, left, right, bank: bank / 100 };
  });
}

/** Dobra a resolução com Catmull-Rom para as curvas não ficarem poligonais. */
function refine(points: ReturnType<typeof parseCenterline>) {
  const count = points.length;
  return points.flatMap((point, i) => {
    const before = points[wrap(i - 1, count)];
    const next = points[wrap(i + 1, count)];
    const after = points[wrap(i + 2, count)];
    const middle = (a: number, b: number, c: number, d: number) => (9 * (b + c) - a - d) / 16;
    return [point, {
      x: middle(before.x, point.x, next.x, after.x),
      y: middle(before.y, point.y, next.y, after.y),
      z: middle(before.z, point.z, next.z, after.z),
      left: (point.left + next.left) / 2,
      right: (point.right + next.right) / 2,
      bank: middle(before.bank, point.bank, next.bank, after.bank),
    }];
  });
}

function windowed(values: number[], radius: number, combine: (slice: number[]) => number) {
  return values.map((_, i) => {
    const slice: number[] = [];
    for (let j = -radius; j <= radius; j++) slice.push(values[wrap(i + j, values.length)]);
    return combine(slice);
  });
}
const average = (slice: number[]) => slice.reduce((sum, value) => sum + value, 0) / slice.length;

/** Afasta o muro nas saídas de curva, sem invadir outro trecho da pista. */
function computeWalls(nodes: TrackNode[], side: 1 | -1) {
  const [straight, outside] = TRACK.scenery.runoff;
  const half = (node: TrackNode) => (side === 1 ? node.left : node.right);
  const corner = nodes.map((node) => (-side * node.curvature > CORNER_CURVATURE ? 1 : 0));
  const spread = windowed(windowed(corner, 14, (s) => Math.max(...s)), 10, average);
  // Onde a área de escape foi medida, vale a largura dela.
  const measured = TRACK.scenery.runoffs
    && windowed(nodes.map((node) => (side === 1 ? node.escapeLeft : node.escapeRight)?.width ?? straight), 3, average);
  const fitted = nodes.map((node, i) => {
    const minimum = half(node) + 1.5;
    let distance = half(node) + (measured ? measured[i] : straight + (outside - straight) * spread[i]);
    for (; distance > minimum; distance -= 1) {
      const point = offsetPoint(node, side * distance);
      const free = nodes.every((other, j) => {
        const gap = Math.hypot(other.x - point.x, other.z - point.z);
        const apart = Math.min(wrap(i - j, nodes.length), wrap(j - i, nodes.length));
        // Longe na volta: precisa caber a área de escape do outro trecho também.
        return apart > 40 ? gap >= Math.max(other.left, other.right) + 4 : gap >= distance - 0.4;
      });
      if (free) break;
    }
    return Math.max(distance, minimum);
  });
  return windowed(windowed(fitted, 4, (s) => Math.min(...s)), 4, average)
    .map((distance, i) => Math.max(distance, half(nodes[i]) + 1.2));
}

const CENTERLINES: Record<TrackId, string> = {
  interlagos: INTERLAGOS_CENTERLINE, monza: MONZA_CENTERLINE, nurburgring: NURBURGRING_CENTERLINE,
  spa: SPA_CENTERLINE,
};

/** O contorno de uma pista para um desenho pequeno ("x,z x,z …"), sem montar a pista. */
export const trackOutline = (id: TrackId) => parseCenterline(CENTERLINES[id])
  .filter((_, i) => i % 2 === 0).map(({ x, z }) => `${x.toFixed(0)},${z.toFixed(0)}`).join(' ');

/** Monta a pista e passa a valer a configuração dela (`TRACK`). */
export function createTrack(id: TrackId): Track {
  useTrackConfig(id);
  const points = refine(parseCenterline(CENTERLINES[id]));
  const count = points.length;
  const heading = points.map((_, i) => {
    const a = points[wrap(i - 1, count)], b = points[wrap(i + 1, count)];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return { tx: (b.x - a.x) / length, tz: (b.z - a.z) / length };
  });
  let total = 0;
  points.forEach((point, i) => {
    const next = points[(i + 1) % count];
    total += Math.hypot(next.x - point.x, next.z - point.z);
  });
  const spacing = total / count;
  const curvature = windowed(points.map((_, i) => {
    const a = heading[wrap(i - 1, count)], b = heading[wrap(i + 1, count)];
    return Math.asin(Math.max(-1, Math.min(1, a.tz * b.tx - a.tx * b.tz))) / (2 * spacing);
  }), 3, average);
  const nodes: TrackNode[] = points.map((point, i) => ({
    ...point, ...heading[i], curvature: curvature[i], wallLeft: 0, wallRight: 0,
    grade: (points[wrap(i + 1, count)].y - points[wrap(i - 1, count)].y) / (2 * spacing),
  }));

  for (const escape of TRACK.scenery.runoffs ?? []) {
    for (let i = Math.round(escape.from / spacing); i <= Math.round(escape.to / spacing); i++) {
      nodes[wrap(i, count)][escape.side === 1 ? 'escapeLeft' : 'escapeRight'] = escape;
    }
  }

  // Muros calculados em um nó a cada dois e interpolados no intermediário.
  const coarse = nodes.filter((_, i) => i % 2 === 0);
  const left = computeWalls(coarse, 1), right = computeWalls(coarse, -1);
  nodes.forEach((node, i) => {
    const a = i >> 1, b = i % 2 ? (a + 1) % coarse.length : a;
    node.wallLeft = (left[a] + left[b]) / 2;
    node.wallRight = (right[a] + right[b]) / 2;
  });

  const roadVertices: number[] = [], roadIndices: number[] = [];
  for (let i = 0; i <= count; i++) {
    const node = nodes[i % count];
    const l = offsetPoint(node, node.left), r = offsetPoint(node, -node.right);
    roadVertices.push(l.x, groundY(node, node.left) + ROAD_LIFT, l.z, r.x, groundY(node, -node.right) + ROAD_LIFT, r.z);
    if (i < count) { const n = i * 2; roadIndices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
  }

  const vergeVertices: number[] = [], vergeIndices: number[] = [];
  for (const side of [1, -1] as const) {
    const base = vergeVertices.length / 3;
    for (let i = 0; i <= count; i++) {
      const node = nodes[i % count];
      const inner = offsetPoint(node, side * (side === 1 ? node.left : node.right));
      const outer = offsetPoint(node, side * ((side === 1 ? node.wallLeft : node.wallRight) + WALL_THICKNESS));
      const height = groundY(node, side * Infinity);
      vergeVertices.push(inner.x, height, inner.z, outer.x, height, outer.z);
      if (i < count) { const n = base + i * 2; vergeIndices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
    }
  }

  const walls: WallSegment[] = [];
  for (const side of [1, -1] as const) for (let i = 0; i < count; i += 2) {
    const from = nodes[i], to = nodes[(i + 2) % count];
    const distance = (node: TrackNode) => side * ((side === 1 ? node.wallLeft : node.wallRight) + WALL_THICKNESS / 2);
    const a = offsetPoint(from, distance(from)), b = offsetPoint(to, distance(to));
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
    if (length < 0.05) continue;
    walls.push({ y: (groundY(from, distance(from)) + groundY(to, distance(to))) / 2, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, halfLength: length / 2 + 0.08, angleY: Math.atan2(-dz, dx) });
  }

  const gate = (index: number): TrackGate => {
    const node = nodes[wrap(index, count)];
    return { x: node.x, z: node.z, tangentX: node.tx, tangentZ: node.tz };
  };
  const spawnNode = nodes[wrap(-Math.round(30 / spacing), count)];
  return {
    id,
    nodes, spacing, roadVertices, roadIndices, vergeVertices, vergeIndices, walls,
    finish: gate(0),
    checkpoints: TRACK.sectorStarts.slice(1).map((meters) => gate(Math.round(meters / spacing))),
    gateHalfWidth: TRACK.gateHalfWidth,
    spawn: spotOn(spawnNode, 0),
    floor: Math.min(...nodes.map((node) => node.y)) - 15,
  };
}
