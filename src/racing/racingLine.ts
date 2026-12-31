import { CARS, type CarModel } from '../physics/carSpecs';
import { groundY, type TrackNode } from '../tracks/Track';
import { TRACK } from '../tracks/trackConfigs';

/** O que o carro consegue fazer. Velocidades em m/s, acelerações em m/s². */
export interface CarLimits {
  topSpeed: number;
  lateralAccel(speed: number): number;
  brakeDecel(speed: number): number;
}

export interface LinePoint { x: number; y: number; z: number }

/** O traçado é sempre o mesmo; as velocidades mudam com a pista seca ou molhada. */
export interface RacingLine {
  readonly points: LinePoint[];
  /** Quanto o traçado vira em cada ponto (1/m), sem sinal. */
  readonly curvature: number[];
  /** Velocidade máxima em cada ponto que ainda permite fazer o que vem depois (m/s). */
  readonly maxSpeed: number[];
  /** Aderência do asfalto usada em `maxSpeed`: 1 no seco. */
  readonly grip: number;
  setGrip(grip: number): void;
  /** Carro para o qual as velocidades valem. */
  readonly car: CarModel;
  setCar(car: CarModel): void;
  /** O mesmo traçado com velocidades próprias: a do jogador, quando o acerto muda só o carro dele. */
  twin(): RacingLine;
}

const G = 9.81;
/** Distância mínima entre o centro da linha e a borda do asfalto: meio carro e folga. */
const EDGE_MARGIN = 1.3;

/**
 * Onde o ponto `i` deixa a curva mais aberta, contando a distância entre os pontos. Sem isso, em curva
 * fechada e larga, os pontos apertados na borda de dentro escondem uma quina.
 */
function smoothest(
  x: (i: number) => number, z: (i: number) => number, a: number, b: number, i: number, c: number, d: number,
): [number, number] {
  const gap = (m: number, n: number) => Math.max(0.3, Math.hypot(x(n) - x(m), z(n) - z(m)));
  const ab = gap(a, b), bi = gap(b, i), ic = gap(i, c), cd = gap(c, d);
  const before = 2 / (ab + bi), here = 2 / (bi + ic), after = 2 / (ic + cd), turn = 1 / bi + 1 / ic;
  const weight = before / (bi * bi) + here * turn * turn + after / (ic * ic);
  const along = (p: (i: number) => number) => (
    (before / bi) * (p(b) / bi + (p(b) - p(a)) / ab)
    + here * turn * (p(b) / bi + p(c) / ic)
    + (after / ic) * (p(c) / ic - (p(d) - p(c)) / cd)
  ) / weight;
  return [along(x), along(z)];
}

/** Traçado ideal: dentro do asfalto, o caminho com as curvas mais abertas. */
function idealPath(nodes: TrackNode[]): LinePoint[] {
  const count = nodes.length;
  const offset = new Array<number>(count).fill(0);
  const x = (i: number) => nodes[i].x + nodes[i].tz * offset[i];
  const z = (i: number) => nodes[i].z - nodes[i].tx * offset[i];

  // Do traço grosso ao fino: as correções longas convergem muito mais rápido.
  for (const stride of [16, 8, 4, 2, 1]) {
    const ids: number[] = [];
    for (let i = 0; i + stride / 2 < count; i += stride) ids.push(i);
    const n = ids.length, at = (k: number) => ids[(k + n) % n];
    for (let pass = 0; pass < 250; pass++) {
      for (let k = 0; k < n; k++) {
        const a = at(k - 2), b = at(k - 1), i = ids[k], c = at(k + 1), d = at(k + 2);
        const node = nodes[i];
        let targetX: number, targetZ: number;
        if (TRACK.pace.wideCorners) [targetX, targetZ] = smoothest(x, z, a, b, i, c, d);
        else {
          targetX = (4 * (x(b) + x(c)) - x(a) - x(d)) / 6;
          targetZ = (4 * (z(b) + z(c)) - z(a) - z(d)) / 6;
        }
        const wanted = (targetX - node.x) * node.tz - (targetZ - node.z) * node.tx;
        offset[i] = Math.max(-Math.max(0, node.right - EDGE_MARGIN),
          Math.min(Math.max(0, node.left - EDGE_MARGIN), wanted));
      }
    }
    // Preenche os nós intermediários antes de refinar.
    for (let k = 0; k < n; k++) {
      const from = ids[k], to = at(k + 1), gap = (to - from + count) % count;
      for (let j = 1; j < gap; j++) {
        offset[(from + j) % count] = offset[from] + (offset[to] - offset[from]) * (j / gap);
      }
    }
  }
  return nodes.map((node, i) => ({ x: x(i), y: groundY(node, offset[i]), z: z(i) }));
}

/** Raio das curvas da linha, como curvatura (1/m), com média curta para tirar ruído. */
export function curvatureOf(points: LinePoint[]) {
  const count = points.length, at = (i: number) => points[(i + count) % count];
  const raw = points.map((b, i) => {
    const a = at(i - 3), c = at(i + 3);
    const area = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
    const sides = Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(c.x - b.x, c.z - b.z) * Math.hypot(c.x - a.x, c.z - a.z);
    return sides ? Math.abs(2 * area / sides) : 0;
  });
  return raw.map((_, i) => {
    let sum = 0;
    for (let k = -2; k <= 2; k++) sum += raw[(i + k + count) % count];
    return sum / 5;
  });
}

export function buildRacingLine(nodes: TrackNode[], limits: (car: CarModel, grip: number) => CarLimits): RacingLine {
  const points = idealPath(nodes), curvature = curvatureOf(points);
  const create = (original?: RacingLine): RacingLine => {
    const line = {
      points, curvature, maxSpeed: [] as number[], grip: 1, car: CARS.gt3,
      setGrip(grip: number) {
        line.grip = grip;
        // Com o mesmo carro no mesmo chão, a conta já está feita.
        line.maxSpeed = original?.car === line.car && original.grip === grip
          ? original.maxSpeed : speedsOf(nodes, points, curvature, limits(line.car, grip));
      },
      setCar(car: CarModel) {
        line.car = car;
        line.setGrip(line.grip);
      },
      twin: () => create(line),
    };
    line.setGrip(1);
    return line;
  };
  return create();
}

/** Quanto a rampa muda por metro: positivo na compressão, negativo na crista. */
function verticalCurvature(nodes: TrackNode[], points: LinePoint[]) {
  const count = nodes.length, reach = 4;
  return nodes.map((_, i) => {
    const a = (i - reach + count) % count, b = (i + reach) % count;
    return (nodes[b].grade - nodes[a].grade) / Math.hypot(points[b].x - points[a].x, points[b].z - points[a].z);
  });
}

/** Quanto a inclinação lateral ajuda (positivo) ou atrapalha em cada ponto, em m/s²: na curva, o lado de dentro mais baixo ajuda. */
function bankHelp(nodes: TrackNode[]) {
  return nodes.map(({ bank, curvature }) => -bank * Math.max(-1, Math.min(1, curvature * 200)) * G);
}

/** Velocidade máxima em cada ponto de um traçado, para um carro com estes limites. */
export function speedsOf(nodes: TrackNode[], points: LinePoint[], curvature: number[], car: CarLimits) {
  const count = points.length;
  const vertical = TRACK.pace.relief ? verticalCurvature(nodes, points) : null, hold = car.lateralAccel(0) / G;
  /** Aderência de lado no ponto `i`, com o peso que o relevo põe ou tira. */
  const grip = (speed: number, i: number) => (vertical
    ? Math.max(0.35 * hold * G, car.lateralAccel(speed) + hold * vertical[i] * speed * speed) : car.lateralAccel(speed));
  const help = bankHelp(nodes), lateral = (speed: number, i: number) => Math.max(1, grip(speed, i) + help[i]);

  // Limite em cada curva. A aderência pode depender da velocidade (asas), por isso repete.
  const maxSpeed = curvature.map((k, i) => {
    let speed = car.topSpeed;
    for (let pass = 0; pass < 12; pass++) {
      const corner = k > 1e-5 ? Math.sqrt(lateral(speed, i) / k) : car.topSpeed;
      speed = (speed + Math.min(car.topSpeed, corner)) / 2;
    }
    return speed;
  });

  // De trás para frente: quanto dá para chegar em cada ponto e ainda frear a tempo.
  // Duas voltas, para a curva do começo valer também no fim da reta.
  for (let step = 2 * count - 1; step >= 0; step--) {
    const i = step % count, j = (i + 1) % count;
    const length = Math.hypot(points[j].x - points[i].x, points[j].z - points[i].z);
    const next = maxSpeed[j];
    // Parte da aderência já está ocupada fazendo a curva; subida ajuda a frear.
    const used = Math.min(0.95, next * next * curvature[j] / lateral(next, j));
    const decel = car.brakeDecel(next) * Math.sqrt(1 - used * used) + G * nodes[i].grade;
    maxSpeed[i] = Math.min(maxSpeed[i], Math.sqrt(next * next + 2 * Math.max(1, decel) * length));
  }
  return maxSpeed;
}
