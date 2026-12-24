import * as THREE from 'three';
import { loft, loftCap, type LoftStation, type SectionPoint } from './bodyLoft';
import { box, GROUND, merge, range } from './carShape';

// Carroceria dos hatches de rua. As medidas ficam em `HatchShape`: outro carro
// da categoria é outra tabela, com as mesmas peças.

export interface HatchShape {
  axle: number;
  halfTrack: number;
  wheelRadius: number;
  archRadius: number;
  /** z, meia largura e altura do capô ou da linha da cintura. */
  body: [z: number, width: number, deck: number][];
  /** z e altura do teto; começa e termina na altura da cintura. */
  roof: [z: number, height: number][];
  /** Meia largura da cabine na cintura e quanto ela fecha por metro de altura. */
  cabin: { width: number; lean: number };
  /** Vidros, em z: para-brisa, laterais e traseiro. O que sobra é coluna. */
  glass: { front: [number, number]; sides: [number, number][]; rear: [number, number] };
}

/** Hatch quadrado, de frente baixa, coluna traseira larga e tampa quase em pé. */
export const TROVAO_SHAPE: HatchShape = {
  axle: 1.23,
  halfTrack: 0.71,
  wheelRadius: 0.3,
  archRadius: 0.355,
  body: [
    [-1.98, 0.735, 0.68], [-1.93, 0.785, 0.73], [-1.8, 0.81, 0.765], [-1.23, 0.832, 0.83], [-0.92, 0.835, 0.875],
    [0, 0.84, 0.9], [1.2, 0.835, 0.92], [1.78, 0.81, 0.92], [1.9, 0.785, 0.9], [1.94, 0.75, 0.88],
  ],
  roof: [[-0.94, 0.87], [-0.24, 1.33], [-0.1, 1.375], [0.35, 1.395], [1.05, 1.375], [1.36, 1.33], [1.42, 1.29], [1.8, 0.91]],
  cabin: { width: 0.785, lean: 0.3 },
  glass: { front: [-0.88, -0.27], sides: [[-0.6, 0.27], [0.36, 1.0]], rear: [1.45, 1.74] },
};

const SILL = 0.19;
const BODY_SIDE = 10, CABIN_SIDE = 8, CABIN_TOP = 8;

function lookUp(table: readonly (readonly number[])[], z: number): number[] {
  const last = table.length - 1;
  if (z <= table[0][0]) return table[0].slice(1);
  if (z >= table[last][0]) return table[last].slice(1);
  let i = 0;
  while (table[i + 1][0] < z) i++;
  const t = (z - table[i][0]) / (table[i + 1][0] - table[i][0]);
  return table[i].slice(1).map((value, k) => value + (table[i + 1][k + 1] - value) * t);
}

export const hubHeight = (shape: HatchShape) => GROUND + shape.wheelRadius;

/** Sem repetir pontos quase iguais, que deixariam faces sem área. */
const ordered = (values: number[]) =>
  values.sort((a, b) => a - b).filter((value, i, all) => i === 0 || value - all[i - 1] > 1e-3);

function bodyStation(shape: HatchShape, z: number): LoftStation {
  const [w, deck] = lookUp(shape.body, z);
  // A borda de baixo sobe em volta das rodas.
  let low = SILL;
  for (const axle of [-shape.axle, shape.axle]) {
    const inside = shape.archRadius ** 2 - (z - axle) ** 2;
    if (inside > 0) low = Math.max(low, hubHeight(shape) + Math.sqrt(inside));
  }
  const profile: SectionPoint[] = [[w * 0.95, SILL], [w * 0.99, SILL + 0.1], [w, 0.5], [w, deck - 0.17], [w * 0.985, deck - 0.05], [w * 0.955, deck - 0.008]];
  let side = profile;
  if (low > SILL) {
    const next = profile.findIndex(([, y]) => y > low), a = profile[next - 1], b = profile[next];
    side = [[a[0] + ((b[0] - a[0]) * (low - a[1])) / (b[1] - a[1]), low], ...profile.slice(next)];
  }
  return { z, side, top: [profile[5], [w * 0.88, deck + 0.004], [w * 0.5, deck + 0.018], [0, deck + 0.022]] };
}

function bodyStations(shape: HatchShape) {
  const arches = [-shape.axle, shape.axle].flatMap((axle) => range(0, 16, 16)
    .map((i) => axle - Math.cos((Math.PI * i) / 16) * shape.archRadius));
  const nose = shape.body[0][0], tail = shape.body[shape.body.length - 1][0];
  return ordered([...shape.body.map(([z]) => z), ...arches, ...range(nose, tail, 16)]).map((z) => bodyStation(shape, z));
}

/** Carroceria sem a cabine. Grupo 0 é lataria; grupo 1, o vão debaixo da cabine, que não se desenha. */
export function hatchBody(shape: HatchShape) {
  const { roof } = shape, from = roof[0][0] + 0.03, to = roof[roof.length - 1][0] - 0.03;
  const stations = ordered([...bodyStations(shape).map(({ z }) => z), from, to]).map((z) => bodyStation(shape, z));
  return loft(stations, {
    sideCount: BODY_SIDE, topCount: 6, uv: (z, arc) => [z, arc],
    group: (z, ring) => (ring > BODY_SIDE && z > from && z < to ? 1 : 0),
  });
}

/** Cabine: grupo 0 é lataria e grupo 1 é vidro. */
export function hatchCabin(shape: HatchShape) {
  const { roof, glass, cabin } = shape;
  const from = roof[0][0], to = roof[roof.length - 1][0];
  const within = (z: number, [a, b]: readonly number[]) => z > a && z < b;
  const stations = ordered([...roof.map(([z]) => z), ...glass.front, ...glass.rear, ...glass.sides.flat(), ...range(from, to, 14)])
    .map((z): LoftStation => {
      const [height] = lookUp(roof, z), base = lookUp(shape.body, z)[1] - 0.03, top = Math.max(height, base + 0.005);
      const w = (y: number) => cabin.width - (y - base) * cabin.lean, edge = Math.min(0.05, (top - base) * 0.3);
      return {
        z,
        side: [[cabin.width, base], [w(top - edge), top - edge]],
        top: [[w(top - edge), top - edge], [w(top) - edge * 0.7, top], [0, top + edge * 0.5]],
      };
    });
  return loft(stations, {
    sideCount: CABIN_SIDE, topCount: CABIN_TOP, uv: (z, arc) => [z, arc],
    group: (z, ring) => {
      if (ring < CABIN_SIDE) return ring > 0 && ring < CABIN_SIDE - 1 && glass.sides.some((span) => within(z, span)) ? 1 : 0;
      return ring > CABIN_SIDE && (within(z, glass.front) || within(z, glass.rear)) ? 1 : 0;
    },
  });
}

/** Peças pretas: fundo, caixas de roda, molduras, frisos e aerofólio. */
export function hatchTrim(shape: HatchShape) {
  const { axle, archRadius } = shape, hub = hubHeight(shape);
  const nose = shape.body[0][0], tail = shape.body[shape.body.length - 1][0];
  const parts: THREE.BufferGeometry[] = [
    box(1.1, 0.56, tail - nose - 0.5, 0, 0.45, 0),
    // Para-choques com lâmina preta e a grade.
    box(1.5, 0.07, 0.1, 0, 0.225, nose - 0.02), box(1.58, 0.05, 0.05, 0, 0.42, nose - 0.075),
    box(1.0, 0.09, 0.02, 0, 0.29, nose - 0.062), box(1.5, 0.135, 0.02, 0, 0.6, nose - 0.006),
    box(1.45, 0.1, 0.1, 0, 0.245, tail + 0.02), box(1.58, 0.05, 0.05, 0, 0.44, tail + 0.075),
    // Aerofólio na ponta do teto e limpador traseiro.
    box(1.1, 0.03, 0.2, 0, 1.345, 1.46, 0.1), box(0.36, 0.012, 0.012, 0.1, 1.0, 1.75, 0, 0, 0.12),
  ];
  for (const side of [-1, 1]) {
    for (const z of [-axle, axle]) {
      parts.push(new THREE.TorusGeometry(archRadius + 0.008, 0.02, 6, 20, Math.PI).rotateY(Math.PI / 2).translate(side * 0.825, hub, z));
    }
    const edge = lookUp(shape.body, 0)[0];
    parts.push(
      box(0.03, 0.07, 2 * (axle - archRadius) - 0.02, side * (edge - 0.005), 0.225, 0),
      box(0.018, 0.045, 2 * (axle - archRadius) - 0.04, side * (edge + 0.002), 0.47, 0),
      box(0.02, 0.026, 0.13, side * (edge + 0.002), 0.78, 0.2),
      box(0.15, 0.1, 0.07, side * 0.885, 0.965, -0.52), box(0.1, 0.03, 0.05, side * 0.8, 0.935, -0.5),
    );
    // Vãos da porta.
    for (const z of [-0.66, 0.31]) parts.push(box(0.004, 0.55, 0.008, side * (edge - 0.001), 0.575, z));
  }
  return merge(parts);
}

/** Pontas da carroceria e para-choques, na cor do carro. */
export function hatchBumpers(shape: HatchShape) {
  const nose = shape.body[0][0], tail = shape.body[shape.body.length - 1][0];
  return merge([
    loftCap(bodyStation(shape, nose), -1), loftCap(bodyStation(shape, tail), 1),
    box(1.56, 0.24, 0.13, 0, 0.37, nose - 0.005), box(1.56, 0.24, 0.13, 0, 0.39, tail + 0.005),
    // Carcaça dos retrovisores, por cima do suporte preto.
    ...[-1, 1].map((side) => box(0.14, 0.05, 0.075, side * 0.885, 1.0, -0.525)),
  ]);
}

/** Fios na cor de destaque: contorno da grade e uma linha na lateral. */
export function hatchAccents(shape: HatchShape) {
  const nose = shape.body[0][0], edge = lookUp(shape.body, 0)[0];
  return merge([
    box(1.52, 0.012, 0.024, 0, 0.67, nose - 0.008), box(1.52, 0.012, 0.024, 0, 0.53, nose - 0.008),
    ...[-1, 1].map((side) => box(0.004, 0.022, 1.4, side * (edge + 0.001), 0.36, 0)),
  ]);
}

const lamp = (radius: number, x: number, y: number, z: number) =>
  new THREE.CylinderGeometry(radius, radius, 0.03, 20).rotateX(Math.PI / 2).translate(x, y, z);

/** Faróis duplos redondos, na grade. */
export function hatchHeadlights(shape: HatchShape) {
  const z = shape.body[0][0] - 0.012;
  return merge([-1, 1].flatMap((side) => [lamp(0.06, side * 0.64, 0.6, z), lamp(0.047, side * 0.5, 0.6, z)]));
}

export function hatchTailLights(shape: HatchShape) {
  const z = shape.body[shape.body.length - 1][0] - 0.01;
  return merge([-1, 1].flatMap((side) => [box(0.27, 0.16, 0.04, side * 0.585, 0.71, z), box(0.05, 0.16, 0.12, side * 0.735, 0.71, z - 0.05)]));
}
