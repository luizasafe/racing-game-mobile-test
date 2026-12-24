import { carLimits } from '../physics/Gt3Vehicle';
import type { Track } from '../tracks/Track';
import { speedsOf, type RacingLine } from './racingLine';

// O ritmo do piloto muito difícil. A linha de frenagem guarda folga para o
// jogador; este piloto conhece a pista e usa quase toda a aderência do carro,
// que é o mesmo. Cada curva aceita um tanto, achado em simulação.

/** Metro do ponto mais lento de cada curva e quanto da aderência ele usa ali. */
const CORNERS: ReadonlyArray<[meters: number, grip: number]> = [
  [374, 0.96], [466, 1.31], [631, 1.035], [1419, 1.16], [1616, 1.065], [2028, 1.3], [2162, 1.095],
  [2324, 1.13], [2456, 1.125], [2777, 1.03], [2915, 1.03], [3011, 1.11], [3265, 1.19],
];
/** Reserva para o que a simulação não viu: outro ritmo de quadros, um toque, uma ultrapassagem. */
const RESERVE = 0.985;
/** No molhado o carro escorrega antes; a reserva é maior. */
const WET_RESERVE = 0.9;
/** Ao trocar de uma curva para a outra, a aderência muda aos poucos: nós para cada lado. */
const BLEND = 6;

/** Velocidade máxima deste piloto em cada ponto da linha, em m/s. */
export function expertSpeeds(track: Track, line: RacingLine): number[] {
  const { nodes, spacing } = track, count = nodes.length, length = count * spacing;
  const reserve = line.grip < 1 ? WET_RESERVE : RESERVE;
  const grip = nodes.map((_, i) => {
    let nearest = Infinity, value = 1;
    for (const [meters, used] of CORNERS) {
      const ahead = (meters - i * spacing + length) % length;
      // A curva que vem pesa mais que a que passou.
      const distance = Math.min(ahead, (length - ahead) * 1.3);
      if (distance < nearest) { nearest = distance; value = used; }
    }
    return value * reserve;
  });
  const curvature = line.curvature.map((bend, i) => {
    let sum = 0;
    for (let k = -BLEND; k <= BLEND; k++) sum += grip[(i + k + count) % count];
    return bend / (sum / (2 * BLEND + 1));
  });
  return speedsOf(nodes, line.points, curvature, {
    topSpeed: carLimits.topSpeed,
    lateralAccel: (speed) => carLimits.cornering(speed, line.grip),
    brakeDecel: (speed) => carLimits.braking(speed, line.grip) * reserve,
  });
}
