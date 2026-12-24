import * as THREE from 'three';
import { loft, loftCap, type LoftStation, type SectionPoint } from './bodyLoft';
import { box, GROUND, merge, range } from './carShape';
import type { HatchId } from '../physics/carSpecs';

// Carroceria dos hatches de rua. As medidas ficam em `HatchShape`: outro carro
// da categoria é outra tabela, com as mesmas peças.

/** Uma peça da frente ou da traseira: centro em x (nos dois lados) e y, e tamanho. */
interface Panel { x: number; y: number; w: number; h: number }

/** O desenho de cada carro: o que se reconhece de longe. */
export interface HatchStyle {
  /** `box`: lâminas à mostra, como nos hatches antigos; `body`: tudo na chapa. */
  bumper: 'box' | 'body';
  /** Quanto a quina de cima da lateral entra, em metros: mais é mais arredondado. */
  shoulder: number;
  /** Raio dos faróis redondos, um por peça; sem ele os faróis são retangulares. */
  roundLamps?: boolean;
  lamps: Panel[];
  tails: Panel[];
  grilles: { y: number; w: number; h: number }[];
  /** Fios na cor de destaque, na frente e na lateral. */
  frontLines: { y: number; w: number }[];
  sideLine: number;
  spoiler: { w: number; depth: number; tilt: number };
  /** Vãos das portas, em z. */
  doors: number[];
  /** Espessura da moldura preta das rodas; 0 deixa sem. */
  arch: number;
  darkRoof: boolean;
  exhausts: number[];
  wheel: { spokes: number; width: number; colour: number };
  plate: string;
}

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
  style: HatchStyle;
}

export const HATCHES: Record<HatchId, HatchShape> = {
  // Quadrado, de frente baixa, coluna traseira larga e tampa quase em pé.
  trovao: {
    axle: 1.23, halfTrack: 0.71, wheelRadius: 0.3, archRadius: 0.355,
    body: [
      [-1.98, 0.735, 0.68], [-1.93, 0.785, 0.73], [-1.8, 0.81, 0.765], [-1.23, 0.832, 0.83], [-0.92, 0.835, 0.875],
      [0, 0.84, 0.9], [1.2, 0.835, 0.92], [1.78, 0.81, 0.92], [1.9, 0.785, 0.9], [1.94, 0.75, 0.88],
    ],
    roof: [[-0.94, 0.87], [-0.24, 1.33], [-0.1, 1.375], [0.35, 1.395], [1.05, 1.375], [1.36, 1.33], [1.42, 1.29], [1.8, 0.91]],
    cabin: { width: 0.785, lean: 0.3 },
    glass: { front: [-0.88, -0.27], sides: [[-0.6, 0.27], [0.36, 1.0]], rear: [1.45, 1.74] },
    style: {
      bumper: 'box', shoulder: 0.045, roundLamps: true,
      lamps: [{ x: 0.64, y: 0.6, w: 0.12, h: 0.12 }, { x: 0.5, y: 0.6, w: 0.094, h: 0.094 }],
      tails: [{ x: 0.585, y: 0.71, w: 0.3, h: 0.16 }],
      grilles: [{ y: 0.6, w: 1.5, h: 0.135 }], frontLines: [{ y: 0.67, w: 1.52 }, { y: 0.53, w: 1.52 }], sideLine: 0.36,
      spoiler: { w: 1.1, depth: 0.2, tilt: 0.1 }, doors: [-0.66, 0.31], arch: 0.02, darkRoof: false, exhausts: [-0.45],
      wheel: { spokes: 5, width: 0.062, colour: 0xb7bcc2 }, plate: 'TROVÃO',
    },
  },
  // Arredondado e discreto: faróis finos, fio de uma ponta à outra e rodas de muitos raios.
  solenne: {
    axle: 1.25, halfTrack: 0.725, wheelRadius: 0.305, archRadius: 0.35,
    body: [
      [-1.99, 0.5, 0.63], [-1.96, 0.62, 0.68], [-1.88, 0.73, 0.735], [-1.72, 0.805, 0.785], [-1.25, 0.845, 0.86], [-0.98, 0.848, 0.9],
      [0, 0.85, 0.925], [1.25, 0.848, 0.95], [1.65, 0.815, 0.95], [1.84, 0.74, 0.94], [1.93, 0.62, 0.91], [1.96, 0.5, 0.88],
    ],
    roof: [[-1.02, 0.9], [-0.6, 1.17], [-0.25, 1.365], [0, 1.425], [0.4, 1.45], [0.95, 1.425], [1.36, 1.36], [1.46, 1.31], [1.84, 0.95]],
    cabin: { width: 0.79, lean: 0.34 },
    glass: { front: [-0.94, -0.24], sides: [[-0.6, 0.18], [0.26, 0.92], [0.98, 1.22]], rear: [1.49, 1.77] },
    style: {
      bumper: 'body', shoulder: 0.085,
      lamps: [{ x: 0.58, y: 0.625, w: 0.34, h: 0.085 }], tails: [{ x: 0.6, y: 0.76, w: 0.3, h: 0.15 }],
      grilles: [{ y: 0.6, w: 0.92, h: 0.055 }, { y: 0.33, w: 0.95, h: 0.12 }], frontLines: [{ y: 0.565, w: 0.95 }], sideLine: 0.33,
      spoiler: { w: 1.0, depth: 0.14, tilt: 0.05 }, doors: [-0.68, 0.22, 0.93], arch: 0, darkRoof: false, exhausts: [-0.5],
      wheel: { spokes: 10, width: 0.03, colour: 0xc6cace }, plate: 'SOLENNE',
    },
  },
  // Alto e parrudo: molduras largas, grade grande, aerofólio de verdade e duas saídas de escape.
  bravor: {
    axle: 1.29, halfTrack: 0.745, wheelRadius: 0.315, archRadius: 0.37,
    body: [
      [-2.02, 0.62, 0.71], [-1.98, 0.72, 0.76], [-1.88, 0.8, 0.81], [-1.68, 0.845, 0.85], [-1.29, 0.868, 0.89], [-0.98, 0.87, 0.925],
      [0, 0.87, 0.95], [1.29, 0.87, 0.96], [1.7, 0.84, 0.96], [1.92, 0.78, 0.95], [1.98, 0.68, 0.92], [2.0, 0.6, 0.9],
    ],
    roof: [[-1.0, 0.925], [-0.3, 1.4], [-0.08, 1.465], [0.4, 1.49], [1.05, 1.465], [1.46, 1.42], [1.54, 1.37], [1.88, 0.955]],
    cabin: { width: 0.815, lean: 0.27 },
    glass: { front: [-0.93, -0.33], sides: [[-0.62, 0.2], [0.29, 1.0]], rear: [1.57, 1.82] },
    style: {
      bumper: 'body', shoulder: 0.055,
      lamps: [{ x: 0.655, y: 0.665, w: 0.27, h: 0.17 }], tails: [{ x: 0.7, y: 0.8, w: 0.2, h: 0.24 }],
      grilles: [{ y: 0.655, w: 0.98, h: 0.1 }, { y: 0.37, w: 1.12, h: 0.2 }], frontLines: [{ y: 0.72, w: 0.98 }, { y: 0.24, w: 1.15 }], sideLine: 0.3,
      spoiler: { w: 1.24, depth: 0.3, tilt: -0.06 }, doors: [-0.68, 0.245, 1.02], arch: 0.036, darkRoof: false, exhausts: [-0.5, 0.5],
      wheel: { spokes: 5, width: 0.09, colour: 0x3a3e44 }, plate: 'BRAVOR',
    },
  },
  // Em cunha: capô baixo, cintura que sobe para trás, teto que cai e grade funda.
  agata: {
    axle: 1.25, halfTrack: 0.73, wheelRadius: 0.305, archRadius: 0.35,
    body: [
      [-1.97, 0.48, 0.6], [-1.93, 0.62, 0.655], [-1.83, 0.75, 0.715], [-1.66, 0.82, 0.765], [-1.25, 0.848, 0.835], [-1.0, 0.85, 0.88],
      [0, 0.852, 0.935], [1.25, 0.86, 1.0], [1.62, 0.825, 1.0], [1.82, 0.75, 0.985], [1.9, 0.64, 0.95], [1.92, 0.56, 0.92],
    ],
    roof: [[-1.04, 0.875], [-0.6, 1.155], [-0.22, 1.345], [0.02, 1.4], [0.35, 1.415], [0.9, 1.37], [1.3, 1.295], [1.42, 1.24], [1.76, 1.0]],
    cabin: { width: 0.79, lean: 0.38 },
    glass: { front: [-0.96, -0.24], sides: [[-0.58, 0.16], [0.23, 0.88]], rear: [1.45, 1.7] },
    style: {
      bumper: 'body', shoulder: 0.07,
      lamps: [{ x: 0.61, y: 0.615, w: 0.36, h: 0.07 }], tails: [{ x: 0.63, y: 0.83, w: 0.34, h: 0.085 }, { x: 0.735, y: 0.75, w: 0.1, h: 0.17 }],
      grilles: [{ y: 0.41, w: 0.86, h: 0.25 }], frontLines: [{ y: 0.545, w: 0.88 }], sideLine: 0.4,
      spoiler: { w: 0.98, depth: 0.22, tilt: 0.02 }, doors: [-0.66, 0.195, 0.9], arch: 0, darkRoof: false, exhausts: [0.48, 0.58],
      wheel: { spokes: 7, width: 0.045, colour: 0x8f959c }, plate: 'ÁGATA',
    },
  },
  // Moderno e curto de frente: teto preto, lanternas finas de lado a lado e entradas de ar.
  faisca: {
    axle: 1.265, halfTrack: 0.725, wheelRadius: 0.31, archRadius: 0.355,
    body: [
      [-1.95, 0.56, 0.7], [-1.91, 0.68, 0.755], [-1.81, 0.775, 0.8], [-1.62, 0.83, 0.835], [-1.265, 0.85, 0.88], [-1.04, 0.85, 0.915],
      [0, 0.85, 0.955], [1.265, 0.855, 0.98], [1.68, 0.83, 0.98], [1.9, 0.765, 0.97], [1.97, 0.66, 0.94], [1.99, 0.58, 0.92],
    ],
    roof: [[-1.08, 0.91], [-0.6, 1.24], [-0.32, 1.4], [-0.08, 1.46], [0.35, 1.475], [1.0, 1.44], [1.44, 1.385], [1.54, 1.33], [1.88, 0.975]],
    cabin: { width: 0.795, lean: 0.33 },
    glass: { front: [-1.0, -0.34], sides: [[-0.68, 0.14], [0.22, 0.92], [0.98, 1.26]], rear: [1.57, 1.82] },
    style: {
      bumper: 'body', shoulder: 0.065,
      lamps: [{ x: 0.64, y: 0.71, w: 0.28, h: 0.05 }, { x: 0.66, y: 0.5, w: 0.13, h: 0.13 }],
      tails: [{ x: 0.38, y: 0.81, w: 0.76, h: 0.045 }, { x: 0.72, y: 0.79, w: 0.2, h: 0.12 }],
      grilles: [{ y: 0.4, w: 1.05, h: 0.27 }], frontLines: [{ y: 0.25, w: 1.0 }, { y: 0.71, w: 0.96 }], sideLine: 0.27,
      spoiler: { w: 1.12, depth: 0.24, tilt: 0.06 }, doors: [-0.74, 0.18, 0.95], arch: 0.014, darkRoof: true, exhausts: [0.5],
      wheel: { spokes: 6, width: 0.055, colour: 0x24272c }, plate: 'FAÍSCA',
    },
  },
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
  const [w, deck] = lookUp(shape.body, z), { shoulder } = shape.style;
  // A borda de baixo sobe em volta das rodas.
  let low = SILL;
  for (const axle of [-shape.axle, shape.axle]) {
    const inside = shape.archRadius ** 2 - (z - axle) ** 2;
    if (inside > 0) low = Math.max(low, hubHeight(shape) + Math.sqrt(inside));
  }
  const profile: SectionPoint[] = [[w * 0.95, SILL], [w * 0.99, SILL + 0.1], [w, 0.5], [w, deck - 0.17], [w - shoulder * 0.33, deck - 0.05], [w - shoulder * 0.9, deck - 0.008]];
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

/** Cabine: grupo 0 é lataria, grupo 1 é vidro e grupo 2 é a chapa do teto. */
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
      return ring > CABIN_SIDE && (within(z, glass.front) || within(z, glass.rear)) ? 1 : 2;
    },
  });
}

const ends = ({ body }: HatchShape) => [body[0][0], body[body.length - 1][0]];

/** z da chapa da frente (-1) ou de trás (1) a esta distância do eixo do carro. */
function skinAt({ body }: HatchShape, end: 1 | -1, x: number) {
  const rows = end < 0 ? body : [...body].reverse();
  const i = rows.findIndex(([, width]) => width >= x);
  if (i <= 0) return rows[0][0];
  const [z0, w0] = rows[i - 1], [z1, w1] = rows[i];
  return z0 + ((z1 - z0) * (x - w0)) / (w1 - w0);
}

const PANEL_STEPS = 10;

/** Faróis e lanternas, dos dois lados: acompanham a chapa no canto e nunca passam da altura do capô. */
function panels(shape: HatchShape, end: 1 | -1, list: Panel[], round = false) {
  return merge(list.flatMap(({ x, y, w, h }) => [-1, 1].map((side) => {
    if (round) return new THREE.CylinderGeometry(w / 2, w / 2, 0.03, 20).rotateX(Math.PI / 2).translate(side * x, y, skinAt(shape, end, x) + end * 0.012);
    const geometry = new THREE.PlaneGeometry(w, h, PANEL_STEPS, 1), { position } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const across = x + position.getX(i), z = skinAt(shape, end, across);
      const top = Math.min(y + h / 2, lookUp(shape.body, z)[1] - 0.03);
      position.setXYZ(i, side * (across + 0.006), position.getY(i) > 0 ? top : Math.min(y - h / 2, top - 0.02), z + end * 0.012);
    }
    geometry.computeVertexNormals();
    return geometry;
  })));
}

/** Peças pretas: fundo, caixas de roda, grades, molduras, frisos e aerofólio. */
export function hatchTrim(shape: HatchShape) {
  const { axle, archRadius, style, roof } = shape, hub = hubHeight(shape), [nose, tail] = ends(shape);
  const parts: THREE.BufferGeometry[] = [box(1.1, 0.56, tail - nose - 0.5, 0, 0.45, 0)];
  if (style.bumper === 'box') {
    parts.push(
      box(1.5, 0.07, 0.1, 0, 0.225, nose - 0.02), box(1.58, 0.05, 0.05, 0, 0.42, nose - 0.075), box(1.0, 0.09, 0.02, 0, 0.29, nose - 0.062),
      box(1.45, 0.1, 0.1, 0, 0.245, tail + 0.02), box(1.58, 0.05, 0.05, 0, 0.44, tail + 0.075));
  } else {
    parts.push(box(1.15, 0.05, 0.12, 0, 0.2, nose + 0.03), box(1.1, 0.15, 0.05, 0, 0.27, tail - 0.012));
  }
  for (const { y, w, h } of style.grilles) parts.push(box(w, h, 0.05, 0, y, nose + 0.009));
  for (const x of style.exhausts) parts.push(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 14).rotateX(Math.PI / 2).translate(x, 0.235, tail + 0.03));
  // Aerofólio na ponta do teto, preso onde a tampa começa a descer.
  const [edgeZ, edgeY] = roof[roof.length - 2], { w, depth, tilt } = style.spoiler;
  parts.push(box(w, 0.03, depth, 0, edgeY + 0.055, edgeZ + depth * 0.2, tilt));
  for (const side of [-1, 1]) {
    if (style.arch) for (const z of [-axle, axle]) {
      const out = lookUp(shape.body, z)[0] - 0.007;
      parts.push(new THREE.TorusGeometry(archRadius + style.arch * 0.4, style.arch, 6, 20, Math.PI).rotateY(Math.PI / 2).translate(side * out, hub, z));
    }
    const [edge, belt] = lookUp(shape.body, 0), length = 2 * (axle - archRadius);
    parts.push(
      box(0.03, 0.07, length - 0.02, side * (edge - 0.005), 0.225, 0),
      box(0.15, 0.1, 0.07, side * (edge + 0.045), belt + 0.065, -0.52), box(0.1, 0.03, 0.05, side * (edge - 0.04), belt + 0.035, -0.5),
    );
    if (style.bumper === 'box') parts.push(box(0.018, 0.045, length - 0.04, side * (edge + 0.002), 0.47, 0));
    style.doors.forEach((z, i) => {
      const low = Math.abs(z - axle) < archRadius ? hub + Math.sqrt(archRadius ** 2 - (z - axle) ** 2) + 0.02 : 0.3, high = belt - 0.05;
      parts.push(box(0.004, high - low, 0.008, side * (lookUp(shape.body, z)[0] - 0.001), (high + low) / 2, z));
      // Maçaneta no fim de cada porta.
      if (i) parts.push(box(0.02, 0.026, 0.13, side * (lookUp(shape.body, z)[0] + 0.002), belt - 0.12, z - 0.11));
    });
  }
  return merge(parts);
}

/** Pontas da carroceria e o que mais vai na cor do carro. */
export function hatchBumpers(shape: HatchShape) {
  const [nose, tail] = ends(shape), [edge, belt] = lookUp(shape.body, 0);
  return merge([
    loftCap(bodyStation(shape, nose), -1), loftCap(bodyStation(shape, tail), 1),
    ...(shape.style.bumper === 'box' ? [box(1.56, 0.24, 0.13, 0, 0.37, nose - 0.005), box(1.56, 0.24, 0.13, 0, 0.39, tail + 0.005)] : []),
    // Carcaça dos retrovisores, por cima do suporte preto.
    ...[-1, 1].map((side) => box(0.14, 0.05, 0.075, side * (edge + 0.045), belt + 0.1, -0.525)),
  ]);
}

/** Fios na cor de destaque: contorno da grade e uma linha na lateral. */
export function hatchAccents(shape: HatchShape) {
  const [nose] = ends(shape), [edge] = lookUp(shape.body, 0), { frontLines, sideLine } = shape.style;
  return merge([
    ...frontLines.map(({ y, w }) => box(w, 0.012, 0.05, 0, y, nose + 0.005)),
    ...[-1, 1].map((side) => box(0.006, 0.022, 1.4, side * (edge + 0.001), sideLine, 0)),
  ]);
}

export const hatchHeadlights = (shape: HatchShape) => panels(shape, -1, shape.style.lamps, shape.style.roundLamps);
export const hatchTailLights = (shape: HatchShape) => panels(shape, 1, shape.style.tails);

/** Onde vão as placas: altura e z, na frente e atrás. */
export function hatchPlates(shape: HatchShape) {
  const [nose, tail] = ends(shape), box = shape.style.bumper === 'box';
  return { front: { y: 0.42, z: nose - (box ? 0.105 : 0.02) }, rear: { y: box ? 0.72 : 0.62, z: tail + 0.008 } };
}
