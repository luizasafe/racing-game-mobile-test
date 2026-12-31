import * as THREE from 'three';
import { groundY, offsetPoint, type Track, type TrackNode } from './Track';

export type Offset = (node: TrackNode) => number;

/** Faixa que acompanha a pista entre dois afastamentos laterais. */
export function ribbon(
  track: Track, inner: Offset, outer: Offset, y: number,
  visible: (node: TrackNode, index: number) => boolean = () => true,
  color?: (index: number) => THREE.Color,
  yOuter = y,
  /** Coordenada de textura; sem ela, valem os metros do mundo. */
  uv?: (meters: number, across: 0 | 1) => [number, number],
) {
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  const count = track.nodes.length;
  for (let i = 0; i < count; i++) {
    const from = track.nodes[i], to = track.nodes[(i + 1) % count];
    if (!visible(from, i) || !visible(to, (i + 1) % count)) continue;
    const base = positions.length / 3;
    for (const step of [0, 1]) for (const across of [0, 1] as const) {
      const node = step ? to : from, height = across ? yOuter : y;
      const lateral = across ? outer(node) : inner(node), point = offsetPoint(node, lateral);
      positions.push(point.x, groundY(node, lateral) + height, point.z);
      uvs.push(...(uv ? uv((i + step) * track.spacing, across) : [point.x, point.z]));
      if (color) { const c = color(i); colors.push(c.r, c.g, c.b); }
    }
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (color) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
