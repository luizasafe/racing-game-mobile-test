import * as THREE from 'three';
import { interpolateTable, loft } from './bodyLoft';
import {
  ARCH_RADIUS, AXLE, bodyStation, bodyStations, box, CABIN, CABIN_SHIFT, cabinStations, HUB_Y, merge, NOSE, range, shadeCorners,
  sweepEnds, TAIL, tint,
} from './carShape';
import { facePanel, type FacePanel } from './facePanel';
import { liveryUv, type Team } from './gt3Livery';

// Peças externas do GT3. Cada função devolve uma malha só, de um material.

type Outline = Array<[number, number]>;
const SIDES = [1, -1] as const;

/** Chapa com contorno livre no plano lateral (z, y) e espessura em x. */
function sidePlate(points: Outline, thickness: number, x: number) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(-z, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
    .rotateY(Math.PI / 2).translate(x - thickness / 2, 0, 0);
}

/** Chapa com contorno livre visto de cima (x, z) e espessura em y. */
function floorPlate(points: Outline, thickness: number, y: number) {
  const outline = [...points, ...points.map(([x, z]): [number, number] => [-x, z]).reverse()];
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  return new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
    .rotateX(-Math.PI / 2).translate(0, y, 0);
}

/** Aerofólio com perfil de asa, ao longo de x. */
function wingBlade(span: number, chord: number, y: number, z: number, angle: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-chord / 2, 0);
  shape.quadraticCurveTo(-chord * 0.2, -chord * 0.13, chord / 2, 0);
  shape.quadraticCurveTo(-chord * 0.1, chord * 0.05, -chord / 2, 0);
  return new THREE.ExtrudeGeometry(shape, { depth: span, bevelEnabled: false, curveSegments: 8 })
    .translate(0, 0, -span / 2).rotateZ(angle).rotateY(-Math.PI / 2).translate(0, y, z);
}

/** Aleta presa na lateral: larga na base e fina na ponta. */
function finlet(side: number, x: number, y: number, z: number, length: number, reach: number, tilt: number) {
  const shape = new THREE.Shape([[-0.05, length / 2], [0, length / 2], [reach, -length * 0.3], [reach * 0.9, -length / 2], [-0.05, -length / 2]]
    .map(([a, b]) => new THREE.Vector2(a * side, b)));
  return new THREE.ExtrudeGeometry(shape, { depth: 0.01, bevelEnabled: false })
    .rotateX(-Math.PI / 2).rotateX(tilt).rotateZ(side * 0.14).translate(side * x, y, z);
}

/** Largura da lateral da carroceria em um ponto visto de lado. */
function sideWidth(z: number, y: number) {
  const { side } = bodyStation(z, -1), i = side.findIndex((point) => point[1] >= y);
  return side[i < 0 ? side.length - 1 : i][0];
}

/** Altura da carroceria em um ponto visto de cima. */
function surfaceHeight(x: number, z: number) {
  const { side, top } = bodyStation(z, -1);
  const line = [...side.slice(-34), ...top], i = line.findIndex((point) => point[0] <= x);
  if (i < 0) return line[line.length - 1][1];
  if (i === 0) return line[0][1];
  const [a, b] = [line[i - 1], line[i]], t = (a[0] - x) / (a[0] - b[0] || 1);
  return a[1] + (b[1] - a[1]) * t;
}

/** Malha de linhas com o mesmo número de pontos. */
function sheet(rows: Array<Array<[number, number, number]>>, flip = false) {
  const columns = rows[0].length, index: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < columns - 1; c++) {
    const a = r * columns + c, b = a + 1, d = a + columns, e = d + 1;
    index.push(...(flip ? [a, b, d, b, e, d] : [a, d, b, b, d, e]));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(rows.length * columns * 2), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Peça fina que acompanha a carroceria, vista de cima, entre duas linhas (x, z). */
function surfacePatch(inner: Outline, outer: Outline, lift: number | number[], side: number) {
  return sheet(inner.map(([ax, az], i) => range(0, 1, 4).map((t): [number, number, number] => {
    const x = ax + (outer[i][0] - ax) * t, z = az + (outer[i][1] - az) * t;
    return [side * x, surfaceHeight(x, z) + (typeof lift === 'number' ? lift : lift[i]), z];
  })), side < 0);
}

/** Remendo rente à lateral, entre dois z e duas alturas; `lean` inclina as pontas. */
function sidePatch(side: number, [z0, z1]: number[], [y0, y1]: number[], lean: number, lift: number) {
  return sheet(range(0, 1, 5).map((t) => range(0, 1, 2).map((k): [number, number, number] => {
    const y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * k + lean * t;
    return [side * (sideWidth(z, y) + lift), y, z];
  })), side > 0);
}

/** Abre a carroceria por baixo da cabine: de fora não se vê, e por dentro fica livre para o interior. */
function openCabinFloor(geometry: THREE.BufferGeometry) {
  const { position } = geometry.attributes, source = geometry.index!.array, kept: number[] = [];
  for (let i = 0; i < source.length; i += 3) {
    const corners = [source[i], source[i + 1], source[i + 2]];
    const average = (axis: 0 | 1 | 2) => corners.reduce((sum, v) => sum + position.getComponent(v, axis), 0) / 3;
    const x = Math.abs(average(0)), z = average(2) - CABIN_SHIFT;
    const covered = z > -0.86 && z < 1.4 && average(1) > 0.78 && x < interpolateTable(CABIN, z)[0] - 0.015;
    if (!covered) kept.push(...corners);
  }
  geometry.setIndex(kept);
  return geometry;
}

/** Separa os quadros de um grupo de material em uma geometria própria. */
function extractGroup(geometry: THREE.BufferGeometry, key: number) {
  const group = geometry.groups.find((entry) => entry.materialIndex === key)!;
  const part = geometry.clone();
  part.clearGroups();
  part.setIndex(Array.from(geometry.index!.array).slice(group.start, group.start + group.count));
  return part;
}

/** Lataria e vidros; a coluna do meio é escura e fica junto dos vidros. */
export function buildShell() {
  const body = loft(bodyStations(), { sideCount: 13, topCount: 10, uv: liveryUv });
  const cabin = loft(cabinStations(), {
    sideCount: 7, topCount: 7, uv: liveryUv,
    group: (z, ring) => {
      const local = z - CABIN_SHIFT;
      if (ring < 1) return 0;
      if (ring < 6) return local > -0.72 && local < 0.86 ? 1 : 0;
      if (ring < 7) return 0;
      return local < -0.12 || local > 0.78 ? 1 : 0;
    },
  });
  const windows: THREE.BufferGeometry[] = [extractGroup(cabin, 1)];
  // Lente dos faróis: do canto do bico até o para-lama.
  for (const side of SIDES) {
    windows.push(sweepEnds(surfacePatch(
      [[0.58, -2.26], [0.62, -2.15], [0.67, -2.04], [0.74, -1.92], [0.82, -1.81]],
      [[0.87, -2.23], [0.895, -2.13], [0.91, -2.02], [0.9, -1.9], [0.87, -1.79]], 0.006, side)));
  }
  return {
    shell: merge([
      shadeCorners(sweepEnds(openCabinFloor(body)), true),
      shadeCorners(extractGroup(cabin, 0), false),
    ]),
    windows: merge(windows),
  };
}

/** Faróis: um filete no contorno de cima e três módulos inclinados. */
export function headlights() {
  const modules = [[0.7, 0.86, -2.17], [0.745, 0.885, -2.07], [0.8, 0.895, -1.97]];
  return merge(SIDES.flatMap((side) => [
    surfacePatch(
      [[0.598, -2.245], [0.636, -2.14], [0.686, -2.03], [0.756, -1.912], [0.826, -1.82]],
      [[0.612, -2.245], [0.65, -2.14], [0.7, -2.03], [0.77, -1.912], [0.834, -1.82]], 0.013, side),
    ...modules.map(([inner, outer, z]) =>
      surfacePatch([[inner, z - 0.026], [inner + 0.012, z + 0.012]], [[outer, z - 0.004], [outer, z + 0.036]], 0.013, side)),
  ]).map(sweepEnds));
}

/** Grade larga no meio e uma entrada de ar de cada lado. */
const FRONT_BUMPER: FacePanel = {
  z: NOSE, facing: -1, across: [0, 0.57, 0.68, 0.93, 1], up: [0, 0.1, 0.6, 0.82, 1], skew: 0.16,
  open: (u, v) => (u < 0.57 && v > 0.1 && v < 0.82) || (u > 0.68 && u < 0.93 && v > 0.1 && v < 0.6),
};
/** Faixa das lanternas em cima e saídas de ar atrás das rodas. */
const REAR_BUMPER: FacePanel = {
  z: TAIL, facing: 1, across: [0, 0.5, 0.9, 0.94, 1], up: [0, 0.08, 0.42, 0.6, 0.9, 1], depth: 0.06,
  open: (u, v) => (u < 0.94 && v > 0.6 && v < 0.9) || (u > 0.5 && u < 0.9 && v > 0.08 && v < 0.42),
};

/** Lanternas: três filetes de cada lado dentro da faixa escura, e a luz de chuva embaixo. */
export function tailLights() {
  const strips = [0.655, 0.735, 0.815];
  const lights = facePanel({
    z: TAIL, facing: 1, across: [0, 0.52, 0.9, 1], up: [0, ...strips.flatMap((v) => [v, v + 0.035]), 1], inset: 0.012, depth: 0,
    open: (u, v) => u < 0.52 || u > 0.9 || !strips.some((from) => v > from && v < from + 0.035),
  });
  return merge([sweepEnds(lights), box(0.09, 0.055, 0.03, 0, 0.3, 2.33)]);
}

/** Telas escuras no fundo das entradas e saídas de ar. */
export function grilles() {
  return merge([
    facePanel({ z: NOSE, facing: -1, across: [0, 1], up: [0, 1], inset: 0.07 }),
    facePanel({ z: TAIL, facing: 1, across: [0, 1], up: [0, 0.55], inset: 0.06 }),
  ].map(sweepEnds));
}

export function paintedParts(team: Team) {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (part: THREE.BufferGeometry, colour: THREE.ColorRepresentation = team.base) => parts.push(tint(part, colour));

  paint(sweepEnds(facePanel(FRONT_BUMPER)));
  paint(sweepEnds(facePanel(REAR_BUMPER)));
  // Ganchos de reboque.
  paint(box(0.04, 0.075, 0.03, 0.46, 0.25, -2.33), team.accent);
  paint(box(0.04, 0.075, 0.03, -0.44, 0.45, 2.21), team.accent);

  for (const side of SIDES) {
    // Persianas sobre as rodas dianteiras e nas saídas de ar do capô.
    for (let i = 0; i < 5; i++) {
      const z = -1.56 + i * 0.085;
      paint(surfacePatch([[0.68, z], [0.68, z + 0.045]], [[0.88, z], [0.88, z + 0.045]], [0.022, 0.004], side));
    }
    for (let i = 0; i < 3; i++) {
      const z = -1.42 + i * 0.1;
      paint(surfacePatch([[0.2, z], [0.2, z + 0.05]], [[0.5, z + 0.05], [0.5, z + 0.1]], [0.026, 0.004], side));
    }
    // Friso das placas da asa.
    paint(box(0.018, 0.028, 0.42, side * 0.95, 1.4, 2.2, -0.05), team.accent);
  }
  return merge(parts);
}

/** Retrovisores vistos de fora: cápsulas de cantos arredondados e hastes. */
export function mirrorPods(team: Team) {
  return merge(SIDES.flatMap((side) => {
    const pod = new THREE.SphereGeometry(1, 16, 12), { position } = pod.attributes;
    for (let i = 0; i < position.count; i++) {
      const soft = (value: number) => Math.sign(value) * Math.abs(value) ** 0.7;
      position.setXYZ(i, soft(position.getX(i)) * 0.095, soft(position.getY(i)) * 0.055, soft(position.getZ(i)) * 0.066);
    }
    pod.computeVertexNormals();
    return [
      tint(pod.translate(side * 0.985, 0.98, -0.61 + CABIN_SHIFT), team.base),
      tint(box(0.2, 0.014, 0.05, side * 0.86, 0.945, -0.6 + CABIN_SHIFT, 0, 0, side * 0.24), 0x1b1d21),
    ];
  }));
}

export function carbonParts() {
  const parts: THREE.BufferGeometry[] = [];
  // Divisor dianteiro em curva, assoalho e saias laterais.
  const lip = range(0, 1, 10).map((x): [number, number] => [x, -2.44 + 0.34 * x ** 2.6]);
  parts.push(floorPlate([...lip, [1.02, -1.8], [0, -1.7]], 0.02, 0.095));
  parts.push(floorPlate([[0, -2.0], [0.62, -1.9], [0.62, 1.9], [0, 1.9]], 0.02, 0.12));
  parts.push(floorPlate([[0, -0.93], [1.0, -0.93], [1.045, -0.6], [1.045, 0.86], [0.98, 0.93], [0, 0.93]], 0.022, 0.1));
  // Barra horizontal da grade.
  parts.push(sweepEnds(facePanel({
    z: NOSE, facing: -1, across: [0, 0.57, 1], up: [0, 0.42, 0.47, 1], skew: 0.16, inset: 0.02, depth: 0.02,
    open: (u, v) => u > 0.57 || v < 0.42 || v > 0.47,
  })));
  // Base do para-choque em carbono.
  parts.push(sweepEnds(facePanel({ z: NOSE, facing: -1, across: [0, 1], up: [0, 0.09], inset: -0.006 })));
  for (const side of SIDES) {
    parts.push(finlet(side, 0.93, 0.36, -1.98, 0.3, 0.15, 0.32));
    parts.push(finlet(side, 0.95, 0.5, -1.94, 0.26, 0.12, 0.34));
    parts.push(sidePlate([[-2.14, 0.1], [-1.8, 0.1], [-1.8, 0.2], [-2.02, 0.23], [-2.14, 0.19]], 0.012, side * 1.01));
    parts.push(sidePlate([[-0.6, 0.1], [0.86, 0.1], [0.92, 0.2], [0.72, 0.2], [0.5, 0.135], [-0.6, 0.125]], 0.012, side * 1.04));
    // Suportes "pescoço de cisne" e placas da asa.
    parts.push(sidePlate([[1.52, 0.87], [1.8, 0.87], [2.0, 1.33], [2.22, 1.4], [2.24, 1.34], [2.07, 1.28], [1.96, 0.87], [1.86, 0.85]], 0.016, side * 0.42));
    parts.push(sidePlate([[1.97, 1.14], [2.06, 1.08], [2.3, 1.1], [2.4, 1.22], [2.42, 1.41], [1.99, 1.39]], 0.014, side * 0.95));
    parts.push(sidePlate([[1.76, 0.16], [2.36, 0.22], [2.38, 0.36], [2.2, 0.4], [1.9, 0.4]], 0.014, side * 0.87));
  }
  parts.push(wingBlade(1.9, 0.36, 1.31, 2.18, 0.12));
  parts.push(wingBlade(1.9, 0.12, 1.385, 2.375, 0.5));
  // Difusor e aletas.
  parts.push(box(1.72, 0.016, 0.62, 0, 0.21, 2.06, -0.24));
  for (const x of [-0.6, -0.36, -0.14, 0.14, 0.36, 0.6]) {
    parts.push(sidePlate([[1.8, 0.11], [2.3, 0.15], [2.38, 0.2], [2.36, 0.33], [1.8, 0.2]], 0.012, x));
  }
  // Tomada de ar baixa no teto e antena.
  const scoop = new THREE.Shape([[-0.2, 0], [0.24, 0], [0.24, 0.02], [-0.02, 0.066], [-0.2, 0.07]].map(([z, y]) => new THREE.Vector2(-z, y)));
  parts.push(new THREE.ExtrudeGeometry(scoop, { depth: 0.3, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.15, 1.236, 0.2 + CABIN_SHIFT));
  parts.push(new THREE.CylinderGeometry(0.003, 0.005, 0.2, 5).rotateX(0.35).translate(0.22, 1.3, 0.62 + CABIN_SHIFT));
  return merge(parts);
}

/** Caixa de roda: um aro escuro, que dá espessura à lataria, e o forro até o miolo do carro. */
function archLiner(side: number, axle: number) {
  const angles = range(-0.3, Math.PI + 0.3, 28);
  return sheet([0.006, -0.03, -0.36].map((offset) => angles.map((angle): [number, number, number] => {
    const reach = ARCH_RADIUS + (offset > 0 ? 0.012 : 0), z = axle + Math.cos(angle) * reach, y = HUB_Y + Math.sin(angle) * reach;
    return [side * (sideWidth(z, y) + offset), y, z];
  })));
}

export function blackParts() {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of SIDES) {
    // Caixas de roda, para não ver através do carro.
    for (const axle of [-AXLE, AXLE]) parts.push(archLiner(side, axle));
    // Fundo das persianas, saída de ar atrás da roda dianteira e entrada antes da traseira.
    parts.push(surfacePatch([[0.66, -1.58], [0.66, -1.36], [0.66, -1.12]], [[0.9, -1.58], [0.9, -1.36], [0.9, -1.12]], 0.003, side));
    parts.push(surfacePatch([[0.18, -1.46], [0.18, -1.28], [0.18, -1.1]], [[0.52, -1.4], [0.52, -1.22], [0.52, -1.04]], 0.003, side));
    parts.push(sidePatch(side, [-0.9, -0.78], [0.26, 0.66], 0.05, 0.004));
    parts.push(sidePatch(side, [0.68, 0.84], [0.5, 0.74], 0.07, 0.004));
    // Escapamentos.
    parts.push(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 18, 1, true).rotateX(Math.PI / 2).translate(side * 0.12, 0.47, 2.25));
    parts.push(new THREE.CylinderGeometry(0.058, 0.058, 0.12, 18, 1, true).rotateX(Math.PI / 2).translate(side * 0.12, 0.47, 2.25));
    parts.push(new THREE.CircleGeometry(0.07, 18).translate(side * 0.12, 0.47, 2.236));
  }
  // Bordas das aberturas e fundo da faixa das lanternas.
  for (const bumper of [FRONT_BUMPER, REAR_BUMPER]) parts.push(sweepEnds(facePanel(bumper, 'rims')));
  parts.push(sweepEnds(facePanel({ z: TAIL, facing: 1, across: [0, 1], up: [0.55, 0.94], inset: 0.03 })));
  // Miolo escuro.
  parts.push(box(1.36, 0.42, 3.7, 0, 0.36, 0), box(1.3, 0.3, 0.8, 0, 0.565, -AXLE), box(1.3, 0.3, 0.8, 0, 0.6, AXLE), box(1.7, 0.5, 1.8, 0, 0.42, 0));
  return merge(parts);
}

