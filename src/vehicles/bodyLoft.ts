import * as THREE from 'three';

/** Um ponto da seção transversal: distância do eixo do carro e altura. */
export type SectionPoint = [x: number, y: number];

export interface LoftStation {
  z: number;
  /** Da borda inferior até a quina, no lado direito. */
  side: SectionPoint[];
  /** Da quina até o eixo do carro. */
  top: SectionPoint[];
}

/** Interpolação cúbica suave (Catmull-Rom não uniforme) de uma tabela por z. */
export function interpolateTable(table: number[][], z: number): number[] {
  const last = table.length - 1;
  if (z <= table[0][0]) return table[0].slice(1);
  if (z >= table[last][0]) return table[last].slice(1);
  let i = 0;
  while (table[i + 1][0] < z) i++;
  const from = table[i], to = table[i + 1];
  const span = to[0] - from[0], t = (z - from[0]) / span;
  const slope = (index: number, column: number) => {
    const a = table[Math.max(0, index - 1)], b = table[Math.min(last, index + 1)];
    return (b[column] - a[column]) / (b[0] - a[0]);
  };
  return from.slice(1).map((value, k) => {
    const column = k + 1, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * value + (t3 - 2 * t2 + t) * span * slope(i, column)
      + (3 * t2 - 2 * t3) * to[column] + (t3 - t2) * span * slope(i + 1, column);
  });
}

/** Curva suave pelos pontos de controle, em amostras densas. */
export function smoothCurve(points: SectionPoint[], samples: number): SectionPoint[] {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  return curve.getPoints(samples).map(({ x, y }) => [x, y]);
}

/** Redistribui a linha em `count` trechos de mesmo comprimento. */
function resample(line: SectionPoint[], count: number): SectionPoint[] {
  const lengths = [0];
  for (let i = 1; i < line.length; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  }
  const total = lengths[lengths.length - 1];
  const result: SectionPoint[] = [];
  let j = 0;
  for (let i = 0; i <= count; i++) {
    const target = (total * i) / count;
    while (j < line.length - 2 && lengths[j + 1] < target) j++;
    const t = (target - lengths[j]) / (lengths[j + 1] - lengths[j] || 1);
    result.push([line[j][0] + (line[j + 1][0] - line[j][0]) * t, line[j][1] + (line[j + 1][1] - line[j][1]) * t]);
  }
  return result;
}

export interface LoftOptions {
  sideCount: number;
  topCount: number;
  /** Coordenada de textura a partir de z e do arco com sinal (negativo à esquerda). */
  uv: (z: number, arc: number) => [number, number];
  /** Grupo de material do quadro; `ring` conta da borda (0) ao eixo do carro. */
  group?: (z: number, ring: number) => number;
}

/** Superfície lisa e simétrica que passa por todas as seções. */
export function loft(stations: LoftStation[], options: LoftOptions) {
  const { sideCount, topCount } = options;
  const half = sideCount + topCount, columns = half * 2 + 1;
  const positions: number[] = [], uvs: number[] = [];
  for (const { z, side, top } of stations) {
    const line = [...resample(side, sideCount), ...resample(top, topCount).slice(1)];
    const arcs = new Array<number>(half + 1).fill(0);
    for (let i = half - 1; i >= 0; i--) {
      arcs[i] = arcs[i + 1] + Math.hypot(line[i][0] - line[i + 1][0], line[i][1] - line[i + 1][1]);
    }
    for (let c = 0; c < columns; c++) {
      const right = c <= half, i = right ? c : columns - 1 - c, sign = right ? 1 : -1;
      positions.push(sign * line[i][0], line[i][1], z);
      uvs.push(...options.uv(z, sign * arcs[i]));
    }
  }
  const groups = new Map<number, number[]>();
  for (let s = 0; s < stations.length - 1; s++) for (let c = 0; c < columns - 1; c++) {
    const ring = c < half ? c : columns - 2 - c;
    const key = options.group?.((stations[s].z + stations[s + 1].z) / 2, ring) ?? 0;
    const list = groups.get(key) ?? [];
    groups.set(key, list);
    const a = s * columns + c, b = a + 1, d = a + columns, e = d + 1;
    list.push(a, b, d, b, e, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const index: number[] = [];
  for (const [key, list] of [...groups].sort((a, b) => a[0] - b[0])) {
    geometry.addGroup(index.length, list.length, key);
    for (const value of list) index.push(value);
  }
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Fecha uma ponta da superfície com uma face plana. */
export function loftCap(station: LoftStation, facing: 1 | -1, inset = 1) {
  const right = [...station.side, ...station.top.slice(1)];
  const outline = [...right, ...right.slice(0, -1).reverse().map(([x, y]): SectionPoint => [-x, y])];
  const middle = outline.reduce((sum, [, y]) => sum + y, 0) / outline.length;
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x * inset, middle + (y - middle) * inset)));
  const geometry = new THREE.ShapeGeometry(shape);
  if (facing === -1) geometry.rotateY(Math.PI);
  return geometry.translate(0, 0, station.z);
}
