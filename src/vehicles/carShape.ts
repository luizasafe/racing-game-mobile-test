import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { interpolateTable, smoothCurve, type LoftStation, type SectionPoint } from './bodyLoft';

// Medidas e formas de base do GT3, usadas pela carroceria e pelo interior.

export const WHEEL_RADIUS = 0.35;
export const WHEEL_WIDTH = 0.3;
export const AXLE = 1.35;
export const TRACK = 0.835;
/** O asfalto fica nesta altura do modelo com a suspensão em repouso. */
export const GROUND = 0.037;
export const HUB_Y = GROUND + WHEEL_RADIUS;
export const ARCH_RADIUS = 0.405;

// z, meia largura, borda inferior, quina, capô a meia largura, capô no eixo.
const BODY = [
  [-2.26, 0.78, 0.2, 0.5, 0.55, 0.56],
  [-2.17, 0.9, 0.17, 0.62, 0.62, 0.62],
  [-1.9, 0.98, 0.15, 0.79, 0.7, 0.68],
  [-1.35, 1.0, 0.15, 0.905, 0.815, 0.765],
  [-0.95, 0.98, 0.14, 0.88, 0.845, 0.835],
  [-0.45, 0.93, 0.13, 0.83, 0.87, 0.89],
  [0.25, 0.925, 0.13, 0.84, 0.885, 0.91],
  [0.85, 0.985, 0.13, 0.92, 0.91, 0.93],
  [1.35, 1.02, 0.15, 0.965, 0.925, 0.93],
  [1.85, 1.0, 0.24, 0.945, 0.93, 0.93],
  [2.18, 0.95, 0.36, 0.905, 0.935, 0.94],
];

// z, meia largura na base, altura da base, altura do teto.
export const CABIN = [
  [-1.0, 0.52, 0.76, 0.83],
  [-0.8, 0.7, 0.78, 0.97],
  [-0.5, 0.78, 0.8, 1.13],
  [-0.14, 0.81, 0.82, 1.235],
  [0.25, 0.81, 0.84, 1.255],
  [0.7, 0.77, 0.86, 1.19],
  [1.2, 0.66, 0.87, 1.06],
  [1.62, 0.5, 0.87, 0.94],
];

export function range(from: number, to: number, count: number) {
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}

export function bodyStation(z: number, archHeight: number): LoftStation {
  const [w, bottom, shoulder, deck, centre] = interpolateTable(BODY, z);
  const h = shoulder - bottom;
  const line = smoothCurve([
    [w * 0.965, bottom], [w, bottom + h * 0.32], [w * 0.985, bottom + h * 0.74],
    [w * 0.9, shoulder], [w * 0.58, deck], [0, centre],
  ], 100);
  // A quina é o ponto de controle 3 de 5; o recorte da roda apara a parte de baixo.
  const side = line.slice(0, 61);
  const cut = side.findIndex(([, y]) => y >= archHeight);
  if (cut > 0) {
    const [a, b] = [side[cut - 1], side[cut]], t = (archHeight - a[1]) / (b[1] - a[1]);
    side.splice(0, cut, [a[0] + (b[0] - a[0]) * t, archHeight]);
  }
  return { z, side, top: line.slice(60) };
}

export function bodyStations() {
  const stations: LoftStation[] = [];
  const plain = (from: number, to: number, count: number) =>
    range(from, to, count).forEach((z) => stations.push(bodyStation(z, -1)));
  const arch = (axle: number) => {
    for (let i = 0; i <= 18; i++) {
      const angle = Math.PI * (1 - i / 18), dz = Math.cos(angle) * ARCH_RADIUS;
      stations.push(bodyStation(axle + dz * 0.9995, HUB_Y + Math.sin(angle) * ARCH_RADIUS));
    }
  };
  plain(-2.26, -AXLE - ARCH_RADIUS, 8);
  arch(-AXLE);
  plain(-AXLE + ARCH_RADIUS, AXLE - ARCH_RADIUS, 16);
  arch(AXLE);
  plain(AXLE + ARCH_RADIUS, 2.18, 6);
  return stations;
}

export function cabinStations() {
  return range(-1.0, 1.62, 30).map((z): LoftStation => {
    const [w, base, roof] = interpolateTable(CABIN, z);
    const h = roof - base;
    const line = smoothCurve([
      [w, base - 0.06], [w * 0.95, base + h * 0.35], [w * 0.8, base + h * 0.8], [w * 0.5, base + h * 0.985], [0, roof],
    ] as SectionPoint[], 80);
    return { z, side: line.slice(0, 41), top: line.slice(40) };
  });
}

export const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.BoxGeometry(w, h, d).applyMatrix4(
    new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));

/** Junta peças do mesmo material em uma malha só, para poupar chamadas de desenho. */
export function merge(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)));
  parts.forEach((part) => part.dispose());
  return merged;
}

export function tint(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  const { r, g, b } = new THREE.Color(color), count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}
