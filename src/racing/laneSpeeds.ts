import { groundY, type Track } from '../tracks/Track';
import { guideLimits } from './carLimits';
import { curvatureOf, speedsOf, type RacingLine } from './racingLine';

// Velocidades fora do traçado ideal. No pelotão quase ninguém consegue andar na
// linha, e uma curva feita mais por dentro ou por fora é mais fechada.

/** Uma faixa a cada tantos metros de desvio, até este número para cada lado. */
const STEP = 2, SIDES = 4;
/** Distância mínima até a borda e trecho em que a faixa volta para dentro da pista, em metros. */
const EDGE = 1.9, BLEND = 24;

/** Uma tabela por conjunto de velocidades do traçado: muda com o carro e com a chuva. */
const tables = new WeakMap<number[], number[][]>();

function build({ nodes, spacing }: Track, line: RacingLine) {
  const count = nodes.length, reach = Math.round(BLEND / 2 / spacing), limits = guideLimits(line.car, line.grip);
  return Array.from({ length: SIDES * 2 + 1 }, (_, lane) => {
    const shift = (lane - SIDES) * STEP;
    if (!shift) return line.maxSpeed;
    const offset = nodes.map((node, i) => {
      const ideal = (line.points[i].x - node.x) * node.tz - (line.points[i].z - node.z) * node.tx;
      return Math.max(EDGE - node.right, Math.min(node.left - EDGE, ideal + shift));
    });
    const points = nodes.map((node, i) => {
      let side = 0;
      for (let k = -reach; k <= reach; k++) side += offset[(i + k + count) % count];
      side /= reach * 2 + 1;
      return { x: node.x + node.tz * side, y: groundY(node, side), z: node.z - node.tx * side };
    });
    return speedsOf(nodes, points, curvatureOf(points), limits);
  });
}

/** Velocidade máxima no ponto `index` para quem anda `shift` metros ao lado do traçado, em m/s. */
export function laneSpeed(track: Track, line: RacingLine, index: number, shift: number) {
  let table = tables.get(line.maxSpeed);
  if (!table) tables.set(line.maxSpeed, table = build(track, line));
  const lane = Math.max(0, Math.min(SIDES * 2, shift / STEP + SIDES)), low = Math.floor(lane), high = Math.ceil(lane);
  return table[low][index] + (table[high][index] - table[low][index]) * (lane - low);
}
