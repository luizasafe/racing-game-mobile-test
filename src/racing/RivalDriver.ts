import { carLimits, steerLimitAt, WHEELBASE } from '../physics/Gt3Vehicle';
import { rotateVector, type DrivingInput, type VehicleState } from '../physics/VehicleBody';
import type { Track } from '../tracks/Track';
import type { Skills } from './DriverProfile';
import type { RacingLine } from './racingLine';
import { locateOnTrack } from './trackPosition';

// O piloto do adversário. Só mexe em volante, acelerador e freio: o carro dele
// tem a mesma física do carro do jogador. Segue o traçado da linha de frenagem
// com um ritmo próprio e, em cada curva, pode errar como um piloto novato.

/** O freio olha este tanto à frente: é o tempo de o pedal encher. */
const BRAKE_LEAD_SECONDS = 0.2;
/** Distância mínima entre o centro do carro e a borda do asfalto. */
const EDGE = 1.2;
/** Na chuva ele fica mais longe da borda e freia mais leve na grama: molhada, ela roda o carro. */
const WET_EDGE = 1.2;
const WET_GRASS_BRAKE = 0.15;
/** Largura de um carro mais uma folga, em metros. */
const CAR_ROOM = 2.9;
/** Lado a lado, mais perto que isto está quase encostando, em metros. */
const SQUEEZED = 2.5;
/** Prevê onde o outro carro vai estar de lado daqui a este tanto. */
const REACT_SECONDS = 0.5;
/** Comprimento de um carro. */
const CAR_LENGTH = 4.6;
/** Em uma curva, só não cede se estiver pelo menos este tanto à frente, em metros. */
const YIELD_MARGIN = 2;
/** Curva: trecho em que a linha pede menos que isto, em m/s. */
const CORNER_SPEED = 190 / 3.6;
/** O piloto decide o que vai fazer na curva este tanto antes dela, em segundos. */
const DECISION_SECONDS = 3.2;

export interface Opponent {
  /** Metros ao longo da pista, de 0 até o comprimento da volta. */
  meters: number;
  /** Metros do centro da pista: positivo à esquerda. */
  lateral: number;
  /** m/s */
  speed: number;
}

interface Mistake {
  /** Multiplica a velocidade que ele acha certa: acima de 1 freou tarde, abaixo freou cedo. */
  pace: number;
  /** Metros para fora do traçado, na direção de fora da curva. */
  wide: number;
}

const NO_MISTAKE: Mistake = { pace: 1, wide: 0 };
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export class RivalDriver {
  /** 1 é o ritmo da linha de frenagem. */
  pace = 1;
  skills: Skills = { steering: 50, braking: 50, aggression: 50 };
  /** De 0 a 1: quanto o jogador costuma errar em cada ponto da pista. */
  troubleAt: (meters: number) => number = () => 0;

  /** Índice do ponto mais lento de cada curva. */
  private readonly corners: number[];
  /** Distância do traçado até o centro da pista em cada ponto. */
  private readonly lineOffset: number[];
  private nearest = -1;
  private nextCorner = -1;
  private mistake = NO_MISTAKE;
  /** Quanto do erro de direção já apareceu, em metros. */
  private wide = 0;
  /** Desvio atual do traçado, para passar ou dar espaço. */
  private shift = 0;
  /** Acabou de ser colocado na pista: começa pela faixa em que está, não pelo traçado. */
  private placed = true;
  private passingSide = 0;
  /** Para onde o outro carro está indo de lado, em m/s, e onde ele estava. */
  private drift = 0;
  private lastSeen: number | null = null;
  private clock = 0;
  private lateral = 0;
  private stopped = 0;
  /** O jogador está fazendo este carro andar mais devagar. */
  heldUp = false;

  constructor(private readonly track: Track, private readonly line: RacingLine, private readonly random = Math.random) {
    this.corners = findCorners(line.maxSpeed, Math.round(60 / track.spacing));
    this.lineOffset = line.points.map((point, i) => {
      const node = track.nodes[i];
      return (point.x - node.x) * node.tz - (point.z - node.z) * node.tx;
    });
  }

  /** Índice do nó da pista em que ele está, ou -1. */
  get node() {
    return this.nearest;
  }

  lineOffsetAt(meters: number) {
    const count = this.lineOffset.length;
    return this.lineOffset[(Math.round(meters / this.track.spacing) + count) % count];
  }

  /** Esquece onde estava; use ao reposicionar o carro. */
  reset() {
    this.nearest = -1;
    this.nextCorner = -1;
    this.mistake = NO_MISTAKE;
    this.wide = 0;
    this.shift = 0;
    this.placed = true;
    this.passingSide = 0;
    this.drift = 0;
    this.lastSeen = null;
    this.stopped = 0;
  }

  /** Parado há alguns segundos, preso em um muro ou de lado: precisa voltar para a pista. */
  get stuck() {
    return this.stopped > 3.5;
  }

  /** Ponto do traçado `meters` à frente de onde ele está, para recolocar o carro. */
  spotAhead(meters: number, lateral?: number): Track['spawn'] {
    const { nodes, spacing } = this.track, count = nodes.length;
    const index = (Math.max(0, this.nearest) + Math.round(meters / spacing) + count) % count;
    const node = nodes[index], side = lateral ?? this.lineOffset[index];
    return {
      x: node.x + node.tz * side, y: node.y, z: node.z - node.tx * side,
      yaw: Math.atan2(-node.tx, -node.tz), pitch: Math.atan(node.grade),
    };
  }

  /** Onde um carro está na pista. `near` é o índice da última busca, ou -1. */
  locate(position: { x: number; z: number }, near: number) {
    return locateOnTrack(this.track, position, near);
  }

  update(delta: number, state: VehicleState, opponent: Opponent | null): DrivingInput {
    const { points, maxSpeed } = this.line, { nodes, spacing } = this.track, count = points.length;
    const { x, z } = state.position, wet = this.line.grip < 1;
    const speed = Math.max(0, state.speedKmh / 3.6);
    const here = this.locate(state.position, this.nearest);
    this.nearest = here.index;
    this.lateral = here.lateral;
    this.clock += delta;
    this.stopped = speed < 2 ? this.stopped + delta : 0;
    this.decide(here.index, speed);

    const node = nodes[here.index];
    const off = here.lateral > node.left || -here.lateral > node.right;
    const reach = 7 + speed * 0.45 + (off ? 8 : 0);
    const ahead = (here.index + Math.round(reach / spacing)) % count;
    const traffic = this.avoid(delta, here, ahead, reach, speed, opponent);

    // Freio: a menor velocidade permitida logo à frente, no ritmo dele.
    const lead = Math.ceil((speed * BRAKE_LEAD_SECONDS) / spacing);
    let limit = Infinity;
    for (let i = 0; i <= lead; i++) limit = Math.min(limit, maxSpeed[(here.index + i) % count]);
    if (limit < carLimits.topSpeed * 0.97) limit *= this.pace * this.mistake.pace;
    // Fora da pista, tira o pé até voltar.
    if (off) limit = Math.min(limit, 27);
    this.heldUp = traffic < limit;
    limit = Math.min(limit, traffic);
    const excess = speed - limit;

    // Volante: mira em um ponto do traçado à frente, com a mão mais ou menos firme.
    const target = points[ahead], targetNode = nodes[ahead];
    // Ao lado de outro carro ele se concentra: a mão treme menos e o erro de abrir demais some.
    const shaky = (1 - this.skills.steering / 100) * (this.passingSide ? 0.3 : 1);
    const wobble = (Math.sin(this.clock * 0.9) + Math.sin(this.clock * 2.3 + 1.7)) * 0.45 * shaky;
    // O erro de direção pode levar para fora; o resto fica dentro do asfalto.
    const offset = this.lineOffset[ahead];
    this.wide += clamp((this.passingSide ? 0 : this.mistake.wide) - this.wide, -3 * delta, 3 * delta);
    const edge = EDGE + (wet ? WET_EDGE : 0);
    const wanted = clamp(offset + this.shift + wobble, -targetNode.right + edge, targetNode.left - edge) - offset + this.wide;
    const dx = target.x + targetNode.tz * wanted - x, dz = target.z - targetNode.tx * wanted - z;
    const forward = rotateVector(state.rotation, { x: 0, y: 0, z: -1 });
    const sideways = dz * forward.x - dx * forward.z;
    const facing = dx * forward.x + dz * forward.z;
    const curvature = (2 * sideways) / Math.max(dx * dx + dz * dz, 1);
    // De costas para a pista, vira tudo até apontar para ela.
    const steering = facing < 0 ? Math.sign(sideways || 1) : clamp((WHEELBASE * curvature) / steerLimitAt(speed, this.line.grip), -1, 1);

    return {
      left: false, right: false, accelerate: true, brake: false, reverse: false, steering,
      // Na grama, freio leve: no fundo o carro roda.
      assist: { brake: clamp(excess / 1.6, 0, off ? (wet ? WET_GRASS_BRAKE : 0.35) : 1), throttle: clamp(-excess, 0, 1) },
    };
  }

  private cornerWithin(meters: number, distance: number) {
    const { spacing, nodes } = this.track, length = nodes.length * spacing;
    return this.corners.some((apex) => (apex * spacing - meters + length) % length < distance);
  }

  /** Antes de cada curva, sorteia se vai fazer direito, frear tarde, frear cedo ou abrir demais. */
  private decide(index: number, speed: number) {
    const count = this.line.points.length, { spacing } = this.track;
    const reach = Math.max(35, speed * DECISION_SECONDS) / spacing;
    const corner = this.corners.find((apex) => (apex - index + count) % count < reach);
    if (corner === undefined) {
      // Entre curvas o erro acaba, mas só depois de a curva passar.
      const since = this.nextCorner < 0 ? Infinity : (index - this.nextCorner + count) % count;
      if (since * spacing > 30 && since < count / 2) this.mistake = NO_MISTAKE;
      return;
    }
    if (corner === this.nextCorner) return;
    this.nextCorner = corner;
    const { steering, braking, aggression } = this.skills, { random } = this;
    const trouble = 0.6 + this.troubleAt(corner * spacing) * 1.4;
    this.mistake = { ...NO_MISTAKE };
    if (random() < (1 - braking / 100) * 0.55 * trouble) {
      const size = 0.4 + random() * 0.6;
      const late = random() < 0.35 + aggression / 200;
      this.mistake.pace = late ? 1 + 0.14 * size : 1 - 0.14 * size;
    }
    if (random() < (1 - steering / 100) * 0.45 * trouble) {
      const outside = -Math.sign(this.track.nodes[corner].curvature);
      this.mistake.wide = outside * (1 + random() * 1.8);
    }
  }

  /**
   * Convivência com o jogador: segue sem encostar, sai de trás para passar e dá
   * espaço quando os dois estão lado a lado. Devolve o limite de velocidade.
   */
  private avoid(delta: number, here: { meters: number }, ahead: number, reachMeters: number, speed: number, opponent: Opponent | null) {
    const { nodes, spacing } = this.track, length = nodes.length * spacing;
    let wanted = 0, limit = Infinity;
    if (this.placed) this.shift = this.lateral - this.lineOffset[ahead];
    this.placed = false;
    const gap = opponent ? ((opponent.meters - here.meters + length * 1.5) % length) - length / 2 : Infinity;
    // O que importa é o traçado no ponto em que os dois vão se encontrar.
    const meeting = opponent && gap > reachMeters ? Math.round(opponent.meters / spacing) % nodes.length : ahead;
    const node = nodes[meeting], offset = this.lineOffset[meeting];
    const low = -node.right + EDGE, high = node.left - EDGE;
    // Logo depois de passar, ainda não fecha a frente do jogador.
    // Se o jogador vem mais rápido, espera ele estar mais longe.
    const closing = opponent ? clamp(opponent.speed - speed, 0, 10) : 0;
    const beside = gap < CAR_LENGTH + 1.4 && gap > -CAR_LENGTH - 5 - closing * 1.5;
    const aggression = this.skills.aggression / 100;
    if (opponent && delta > 0) {
      const moved = this.lastSeen === null ? 0 : clamp((opponent.lateral - this.lastSeen) / delta, -6, 6);
      this.drift += (moved - this.drift) * Math.min(1, delta * 8);
      this.lastSeen = opponent.lateral;
    }
    if (opponent && (beside || (gap > 0 && gap < 12 + aggression * 12 + Math.max(0, speed - opponent.speed) * 3))) {
      // Lado: o que já ocupa, se couber; senão, o que tem mais espaço.
      const room = (side: number) => (side > 0 ? high - opponent.lateral : opponent.lateral - low);
      if (!this.passingSide) {
        const mine = Math.sign((beside ? this.lateral : offset) - opponent.lateral) || 1;
        this.passingSide = room(mine) >= CAR_ROOM ? mine : room(-mine) > room(mine) ? -mine : mine;
      } else if (!beside && room(this.passingSide) < CAR_ROOM && room(-this.passingSide) > room(this.passingSide) + 1) {
        this.passingSide *= -1;
      }
      const goal = opponent.lateral + this.passingSide * CAR_ROOM;
      // Lado a lado, mantém a própria faixa: só volta ao traçado quando o outro carro sair dali.
      const lane = beside ? this.lateral : goal;
      // Se o traçado já passa longe do outro carro, segue o traçado.
      const clear = this.passingSide > 0 ? Math.max(offset, goal, lane) : Math.min(offset, goal, lane);
      wanted = clamp(clear, low, high) - offset;
      const apart = (this.lateral - opponent.lateral) * this.passingSide;
      if (gap > 0 && apart < 2.2) {
        // Atrás dele e ainda sem espaço: guarda distância. Quem é agressivo chega mais perto.
        const free = gap - CAR_LENGTH - (5 - aggression * 3.5);
        limit = free > 0 ? Math.sqrt(opponent.speed ** 2 + 2 * 7 * free) : Math.max(gap > CAR_LENGTH + 0.8 ? 2.5 : 0, opponent.speed - (gap < CAR_LENGTH ? 1 : 2 - free));
      }
      // Espremido pelo outro carro e sem estar na frente: alivia antes de encostar.
      if (beside && gap > -YIELD_MARGIN && apart < SQUEEZED) limit = Math.min(limit, Math.max(3, opponent.speed - 4));
      // Chegando lado a lado em uma curva sem estar na frente, cede e entra atrás.
      if (beside && gap > -YIELD_MARGIN && this.cornerWithin(here.meters, 140)) limit = Math.min(limit, Math.max(3, opponent.speed - 3));
    } else {
      this.passingSide = 0;
    }
    // Muda de lado aos poucos, como quem gira o volante com calma.
    const step = 3.2 * delta;
    this.shift += clamp(wanted - this.shift, -step, step);
    // Lado a lado, o espaço do outro carro vale já: o traçado nunca o leva para cima dele.
    if (opponent && beside) {
      // Se ele vem para cá, abre espaço antes de ele chegar.
      const coming = Math.max(0, this.drift * this.passingSide) * REACT_SECONDS;
      const free = clamp(opponent.lateral + this.passingSide * (CAR_ROOM + coming), low, high) - this.lineOffset[ahead];
      this.shift = this.passingSide > 0 ? Math.max(this.shift, free) : Math.min(this.shift, free);
    }
    return limit;
  }
}

/** Pontos mais lentos da linha, um por curva. */
function findCorners(maxSpeed: number[], reach: number) {
  const count = maxSpeed.length, corners: number[] = [];
  maxSpeed.forEach((speed, i) => {
    if (speed > CORNER_SPEED) return;
    for (let k = 1; k <= reach; k++) {
      if (maxSpeed[(i + k) % count] < speed || maxSpeed[(i - k + count) % count] <= speed) return;
    }
    corners.push(i);
  });
  return corners;
}
