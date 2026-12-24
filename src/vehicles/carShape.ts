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

// z, meia largura, borda inferior, quina, capô a meia largura, capô no eixo, cintura.
const BODY = [
  [-2.32, 0.88, 0.17, 0.535, 0.585, 0.6, 1],
  [-2.2, 0.945, 0.16, 0.655, 0.655, 0.655, 1],
  [-1.95, 0.99, 0.15, 0.79, 0.715, 0.71, 1],
  [-1.6, 1.01, 0.15, 0.885, 0.765, 0.755, 1],
  [-1.32, 1.015, 0.15, 0.91, 0.8, 0.79, 1],
  [-0.95, 0.985, 0.14, 0.88, 0.825, 0.825, 0.965],
  [-0.5, 0.945, 0.13, 0.84, 0.85, 0.865, 0.945],
  [0.2, 0.935, 0.13, 0.84, 0.87, 0.89, 0.945],
  [0.8, 0.98, 0.13, 0.905, 0.89, 0.9, 0.955],
  [1.12, 1.02, 0.14, 0.95, 0.9, 0.9, 0.99],
  [1.4, 1.03, 0.15, 0.965, 0.9, 0.895, 1],
  [1.85, 1.0, 0.24, 0.93, 0.89, 0.885, 1],
  [2.2, 0.955, 0.36, 0.885, 0.905, 0.92, 1],
];
/** Pontas da carroceria: a face dianteira e a traseira ficam nestes planos. */
export const NOSE = -2.32;
export const TAIL = 2.2;

/** A cabine fica recuada, atrás de um capô longo; o interior acompanha. */
export const CABIN_SHIFT = 0.24;
// z a partir do recuo, meia largura na base, altura da base, altura do teto.
export const CABIN = [
  [-1.02, 0.56, 0.78, 0.83],
  [-0.8, 0.7, 0.8, 0.97],
  [-0.5, 0.78, 0.8, 1.13],
  [-0.14, 0.81, 0.82, 1.235],
  [0.25, 0.81, 0.84, 1.25],
  [0.7, 0.77, 0.86, 1.19],
  [1.2, 0.66, 0.87, 1.06],
  [1.68, 0.5, 0.87, 0.92],
];

export function range(from: number, to: number, count: number) {
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}

export function bodyStation(z: number, archHeight: number): LoftStation {
  const [w, bottom, shoulder, deck, centre, waist] = interpolateTable(BODY, z);
  const h = shoulder - bottom;
  // Lateral com cintura e uma quina marcada em cima, como nos para-lamas alargados.
  const line = smoothCurve([
    [w * 0.965, bottom], [w * 0.99, bottom + h * 0.2], [w * waist, bottom + h * 0.52],
    [w, bottom + h * 0.86], [w * 0.93, shoulder], [w * 0.62, deck], [0, centre],
  ], 120);
  // A quina é o ponto de controle 4 de 6; o recorte da roda apara a parte de baixo.
  const side = line.slice(0, 81);
  const cut = side.findIndex(([, y]) => y >= archHeight);
  if (cut > 0) {
    const [a, b] = [side[cut - 1], side[cut]], t = (archHeight - a[1]) / (b[1] - a[1]);
    side.splice(0, cut, [a[0] + (b[0] - a[0]) * t, archHeight]);
  }
  return { z, side, top: line.slice(80) };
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
  plain(NOSE, -AXLE - ARCH_RADIUS, 8);
  arch(-AXLE);
  plain(-AXLE + ARCH_RADIUS, AXLE - ARCH_RADIUS, 16);
  arch(AXLE);
  plain(AXLE + ARCH_RADIUS, TAIL, 6);
  return stations;
}

export function cabinStations() {
  return range(-1.02, 1.68, 30).map((z): LoftStation => {
    const [w, base, roof] = interpolateTable(CABIN, z);
    const h = roof - base;
    const line = smoothCurve([
      [w, base - 0.06], [w * 0.95, base + h * 0.35], [w * 0.8, base + h * 0.8], [w * 0.5, base + h * 0.985], [0, roof],
    ] as SectionPoint[], 80);
    return { z: z + CABIN_SHIFT, side: line.slice(0, 41), top: line.slice(40) };
  });
}

/**
 * Arredonda o bico e a traseira vistos de cima: quanto mais longe do eixo do
 * carro, mais a ponta recua. Entre as rodas nada muda.
 */
export function sweepEnds(geometry: THREE.BufferGeometry) {
  const { position } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i), out = Math.min(1.05, Math.abs(position.getX(i))) ** 2.4;
    const nose = Math.max(0, (-1.76 - z) / 0.56), tail = Math.max(0, (z - 1.76) / 0.44);
    position.setZ(i, z + out * (0.3 * nose - 0.16 * tail));
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Sombra que o próprio carro faz nos cantos: embaixo, nas caixas de roda e no pé dos vidros. */
export function shadeCorners(geometry: THREE.BufferGeometry, deck: boolean) {
  const { position } = geometry.attributes, colors = new Float32Array(position.count * 3);
  const step = (low: number, high: number, value: number) => THREE.MathUtils.smoothstep(value, low, high);
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(position.getX(i)), y = position.getY(i), z = position.getZ(i);
    let light = 0.45 + 0.55 * step(0.12, 0.55, y);
    for (const axle of [-AXLE, AXLE]) {
      if (y < 0.86) light *= 0.7 + 0.3 * step(0, 0.13, Math.hypot(z - axle, y - HUB_Y) - ARCH_RADIUS);
    }
    const local = z - CABIN_SHIFT;
    if (deck && y > 0.72 && local > -1.1 && local < 1.75) {
      const foot = Math.abs(x - interpolateTable(CABIN, local)[0]);
      light *= 0.62 + 0.38 * step(0, 0.13, foot);
    }
    colors.fill(light, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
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
