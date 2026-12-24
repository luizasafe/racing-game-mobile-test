import * as THREE from 'three';
import { bodyStation } from './carShape';
import type { SectionPoint } from './bodyLoft';

export interface FacePanel {
  /** Ponta da carroceria que o painel fecha. */
  z: number;
  /** -1 olha para a frente, 1 para trás. */
  facing: 1 | -1;
  /** Divisões da metade da largura, de 0 (eixo) a 1 (lateral). */
  across: number[];
  /** Divisões da altura, de 0 a 1. */
  up: number[];
  /** Abertura no trecho com este centro. */
  open?: (across: number, up: number) => boolean;
  /** Abre as aberturas embaixo e fecha em cima, em trapézio. */
  skew?: number;
  /** Quanto o meio do painel avança para fora. */
  bulge?: number;
  /** Quanto o painel fica para dentro da carroceria. */
  inset?: number;
  /** Fundura das bordas das aberturas. */
  depth?: number;
}

/** O que gerar: a face com os furos ou só as bordas internas deles, de outro material. */
type PanelPart = 'face' | 'rims';

/** Acrescenta divisões entre as marcadas, para o painel acompanhar as curvas. */
function subdivide(marks: number[], step: number) {
  const result = [marks[0]];
  for (let i = 1; i < marks.length; i++) {
    const pieces = Math.max(1, Math.ceil((marks[i] - marks[i - 1]) / step));
    for (let k = 1; k <= pieces; k++) result.push(marks[i - 1] + ((marks[i] - marks[i - 1]) * k) / pieces);
  }
  return result;
}

/** Abscissa em que a linha cruza uma altura, ou altura em que cruza uma abscissa. */
function crossing(line: SectionPoint[], axis: 0 | 1, value: number) {
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    if ((a[axis] - value) * (b[axis] - value) > 0 || a[axis] === b[axis]) continue;
    const t = (value - a[axis]) / (b[axis] - a[axis]);
    return a[1 - axis] + (b[1 - axis] - a[1 - axis]) * t;
  }
  const near = Math.abs(line[0][axis] - value) < Math.abs(line[line.length - 1][axis] - value) ? line[0] : line[line.length - 1];
  return near[1 - axis];
}

/**
 * Face do bico ou da traseira, no contorno exato da carroceria e com aberturas
 * de verdade: grade, entradas de ar, faixa das lanternas.
 */
export function facePanel({ z, facing, across, up, open, skew = 0, bulge = 0.03, inset = 0, depth = 0.09 }: FacePanel, part: PanelPart = 'face') {
  const { side, top } = bodyStation(z, -1);
  const bottom = side[0][1], shoulder = side[side.length - 1];
  const halfAcross = subdivide(across, 0.09), rows = subdivide(up, 0.12);
  const columns = [...halfAcross.slice(1).reverse().map((value) => -value), ...halfAcross];
  const point = (column: number, v: number, sink = 0): [number, number, number] => {
    const u = column + skew * (0.5 - v) * Math.sin(Math.PI * column);
    const width = crossing(side, 1, bottom + (shoulder[1] - bottom) * v), x = Math.abs(u) * width;
    const ceiling = x >= shoulder[0] ? shoulder[1] : crossing(top, 0, x);
    const out = bulge * (1 - (2 * v - 1) ** 2) * (1 - Math.abs(u) ** 4);
    return [Math.sign(u) * x, bottom + (ceiling - bottom) * v, z + facing * (out - inset - sink)];
  };
  const isOpen = (c: number, r: number) => {
    if (c < 0 || r < 0 || c >= columns.length - 1 || r >= rows.length - 1) return false;
    return open?.(Math.abs(columns[c] + columns[c + 1]) / 2, (rows[r] + rows[r + 1]) / 2) ?? false;
  };
  const positions: number[] = [], uvs: number[] = [], index: number[] = [];
  const push = (p: [number, number, number]) => {
    positions.push(...p);
    uvs.push(p[0], p[1]);
    return positions.length / 3 - 1;
  };
  const grid = part === 'face' ? rows.map((v) => columns.map((u) => push(point(u, v)))) : [];
  const quad = (a: number, b: number, c: number, d: number) =>
    index.push(...(facing === 1 ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
  const wall = (a: [number, number], b: [number, number]) =>
    quad(push(point(...a)), push(point(...b)), push(point(...a, depth)), push(point(...b, depth)));
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < columns.length - 1; c++) {
    if (!isOpen(c, r)) {
      if (part === 'face') quad(grid[r][c], grid[r][c + 1], grid[r + 1][c], grid[r + 1][c + 1]);
      continue;
    }
    if (part === 'face') continue;
    const [u0, u1, v0, v1] = [columns[c], columns[c + 1], rows[r], rows[r + 1]];
    if (!isOpen(c, r - 1)) wall([u0, v0], [u1, v0]);
    if (!isOpen(c, r + 1)) wall([u1, v1], [u0, v1]);
    if (!isOpen(c - 1, r)) wall([u0, v1], [u0, v0]);
    if (!isOpen(c + 1, r)) wall([u1, v0], [u1, v1]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
