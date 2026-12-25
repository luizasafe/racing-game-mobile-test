import { rotateVector, type DrivingInput, type VehicleState } from '../physics/VehicleBody';
import type { CarModel } from '../physics/carSpecs';
import type { Track } from '../tracks/Track';
import { expertSpeeds } from './expertPace';
import { laneSpeed } from './laneSpeeds';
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

/** Como o piloto disputa posição com outro carro. */
interface Racecraft {
  /** Em uma curva, só não cede se estiver pelo menos este tanto à frente, em metros. */
  yieldMargin: number;
  /** A que distância da curva ele decide se cede, em metros. */
  yieldBefore: number;
  /** Distância lateral que ele exige antes de emparelhar, em metros. */
  apart: number;
  /** Troca de faixa, em m/s: para passar, na volta ao traçado e, atrás do outro carro, no meio de uma curva. */
  changeLane: number;
  returnToLine: number;
  inCorner: number;
}
const COMMON: Racecraft = { yieldMargin: 2, yieldBefore: 140, apart: 2.2, changeLane: 3.2, returnToLine: 3.2, inCorner: 3.2 };
/**
 * O muito difícil sai de trás na reta, freia por dentro e só cede quando a curva
 * chega. No meio dela não troca de faixa: no limite do pneu, isso o jogaria para fora.
 */
const EXPERT: Racecraft = { yieldMargin: 1, yieldBefore: 90, apart: 2.7, changeLane: 5, returnToLine: 2, inCorner: 0.4 };
/** Traçado mais fechado que isto (1/m) já é meio de curva para a troca de faixa. */
const BENT = 0.0035;
/** Ele escolhe o lado de dentro da curva que está a menos que isto, em metros. */
const INSIDE_BEFORE = 200;
/** Curva: trecho em que a linha pede menos que isto, em m/s. */
const CORNER_SPEED = 190 / 3.6;
/** O piloto decide o que vai fazer na curva este tanto antes dela, em segundos. */
const DECISION_SECONDS = 3.2;

/**
 * Volante do piloto muito difícil: gira um pouco mais quando a frente escorrega
 * com a velocidade (`slip`) e corrige quando o carro vira menos ou mais do que
 * ele pediu (`turn`). `smooth` tira o ruído do giro medido, em segundos.
 */
const EXPERT_STEERING = { slip: 0.002, turn: 0.15, smooth: 0.05 };
/** Quando erra, ele erra menos: fração do erro de um piloto comum. */
const EXPERT_MISTAKE = 0.3;
/** Fora do traçado as curvas são mais fechadas: quanto ele alivia por metro de desvio, e no máximo. */
const OFF_LINE = { perMeter: 0.025, most: 0.1 };
/**
 * Em pelotão quase todos correm fora do traçado: a mais de `onLine` metros dele, usam a
 * velocidade da própria faixa. Deixam mais folga da borda (metros).
 * `dodge` e `inCorner`: troca de faixa mais rápida que fazem, sempre e no meio da curva (m/s).
 * Os erros são menores, para não bater em série. `braking`: freada com que contam atrás de
 * outro carro (m/s²); menor que a de `FOLLOW_BRAKING` porque, no vácuo, chegam mais rápido.
 */
const PACK = { onLine: 0.5, edge: 0.7, dodge: 5, inCorner: 1.2, mistake: 0.5, braking: 5.5 };
/** Freada com que ele conta para não alcançar o carro da frente, em m/s². */
const FOLLOW_BRAKING = 7;

/** De 0 a 100. Quanto maior, menos ele erra; a agressividade muda como ele erra e disputa. */
export interface Skills {
  /** Direção: manter o carro no traçado. */
  steering: number;
  /** Frenagem: chegar às curvas na velocidade certa. */
  braking: number;
  aggression: number;
}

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
  /** De 0 a 1: quanto da folga da linha de frenagem ele dispensa. Em 1, pilota no limite do carro. */
  expertise = 0;
  /** Disputa posição como o muito difícil: sai de trás e ultrapassa. */
  racer = false;

  /** Corre em pelotão, com vários carros em volta. */
  inPack = false;

  /** Índice do ponto mais lento de cada curva. */
  private corners: number[] = [];
  /** Carro para o qual as curvas foram achadas. */
  private cornersOf: CarModel | null = null;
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
  /** Rumo do carro no quadro anterior e giro medido, em rad/s: positivo à direita. */
  private heading: number | null = null;
  private turning = 0;
  /** Velocidades do piloto muito difícil, para a aderência em que foram calculadas. */
  private expertPace: { grip: number; speeds: number[] } | null = null;
  /** O jogador está fazendo este carro andar mais devagar. */
  heldUp = false;

  constructor(private readonly track: Track, private readonly line: RacingLine, private readonly random = Math.random) {
    this.studyCar();
    this.lineOffset = line.points.map((point, i) => {
      const node = track.nodes[i];
      return (point.x - node.x) * node.tz - (point.z - node.z) * node.tx;
    });
  }

  /** Outro carro tem outras velocidades: acha as curvas de novo. */
  private studyCar() {
    if (this.cornersOf === this.line.car) return;
    this.cornersOf = this.line.car;
    this.expertPace = null;
    this.corners = findCorners(this.line.maxSpeed, Math.round(60 / this.track.spacing), Math.min(CORNER_SPEED, this.line.car.limits.topSpeed * 0.95));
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
    this.studyCar();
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
    this.heading = null;
    this.turning = 0;
  }

  /** Guarda o que ele está fazendo, para o flashback. */
  remember(): () => void {
    const {
      pace, skills, expertise, racer, nearest, nextCorner, mistake, wide, shift, placed, passingSide,
      drift, lastSeen, clock, lateral, stopped, heading, turning, heldUp,
    } = this;
    return () => {
      Object.assign(this, {
        pace, skills, expertise, racer, nearest, nextCorner, mistake, wide, shift, placed, passingSide,
        drift, lastSeen, clock, lateral, stopped, heading, turning, heldUp,
      });
    };
  }

  /** Passou a vigiar outro carro: o que sabia do anterior não vale. */
  meet() {
    this.passingSide = 0;
    this.drift = 0;
    this.lastSeen = null;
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

  update(delta: number, state: VehicleState, opponent: Opponent | null, others: readonly Opponent[] = []): DrivingInput {
    const { points, car } = this.line, { nodes, spacing } = this.track, count = points.length;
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
    const lane = this.placed ? null : this.shift;
    const traffic = Math.min(this.avoid(delta, here, ahead, reach, speed, opponent), this.mindOthers(here, ahead, speed, others));
    // Espremido entre vários, não dá um golpe de volante.
    if (this.inPack && lane !== null) this.shift = clamp(this.shift, lane - PACK.dodge * delta, lane + PACK.dodge * delta);

    // Freio: a menor velocidade permitida logo à frente, no ritmo dele.
    const lead = Math.ceil((speed * BRAKE_LEAD_SECONDS) / spacing);
    let limit = Infinity;
    for (let i = 0; i <= lead; i++) limit = Math.min(limit, this.speedAt((here.index + i) % count));
    if (limit < car.limits.topSpeed * 0.97) limit *= this.pace * this.mistake.pace;
    if (limit < car.limits.topSpeed * 0.97) limit *= 1 - this.expertise * Math.min(OFF_LINE.most, Math.abs(this.shift) * OFF_LINE.perMeter);
    if (this.inPack && Math.abs(this.shift) > PACK.onLine) {
      for (let i = 0; i <= lead; i++) limit = Math.min(limit, laneSpeed(this.track, this.line, (here.index + i) % count, this.shift) * this.pace);
    }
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
    const edge = this.edge + (wet ? WET_EDGE : 0);
    const wanted = clamp(offset + this.shift + wobble, -targetNode.right + edge, targetNode.left - edge) - offset + this.wide;
    const dx = target.x + targetNode.tz * wanted - x, dz = target.z - targetNode.tx * wanted - z;
    const forward = rotateVector(state.rotation, { x: 0, y: 0, z: -1 });
    const sideways = dz * forward.x - dx * forward.z;
    const facing = dx * forward.x + dz * forward.z;
    const curvature = (2 * sideways) / Math.max(dx * dx + dz * dz, 1);
    const angle = car.spec.wheelbase * curvature + this.correction(delta, forward, speed, curvature);
    // De costas para a pista, vira tudo até apontar para ela.
    const steering = facing < 0 ? Math.sign(sideways || 1) : clamp(angle / car.steerLimitAt(speed, this.line.grip), -1, 1);

    return {
      left: false, right: false, accelerate: true, brake: false, reverse: false, steering,
      // Na grama, freio leve: no fundo o carro roda.
      assist: { brake: clamp(excess / 1.6, 0, off ? (wet ? WET_GRASS_BRAKE : 0.35) : 1), throttle: clamp(-excess, 0, 1) },
    };
  }

  /** Velocidade máxima em um ponto, para este piloto. */
  private speedAt(index: number) {
    const { grip, maxSpeed } = this.line;
    if (!this.expertise) return maxSpeed[index];
    if (this.expertPace?.grip !== grip) this.expertPace = { grip, speeds: expertSpeeds(this.track, this.line) };
    return maxSpeed[index] + (this.expertPace.speeds[index] - maxSpeed[index]) * this.expertise;
  }

  /** Tamanho dos erros dele, em relação aos de um piloto comum. */
  private get mistakeSize() {
    return (1 + (EXPERT_MISTAKE - 1) * this.expertise) * (this.inPack ? PACK.mistake : 1);
  }

  /** Volante a mais, em radianos, para o carro virar o que foi pedido mesmo escorregando. */
  private correction(delta: number, forward: { x: number; z: number }, speed: number, curvature: number) {
    const heading = Math.atan2(forward.x, -forward.z), before = this.heading ?? heading;
    this.heading = heading;
    if (delta > 0) {
      const turned = Math.atan2(Math.sin(heading - before), Math.cos(heading - before)) / delta;
      this.turning += (turned - this.turning) * Math.min(1, delta / EXPERT_STEERING.smooth);
    }
    // Fora do traçado a curva é mais fechada e a frente escorrega mais: no pelotão todos corrigem.
    const care = this.inPack ? 1 : this.expertise;
    if (!care) return 0;
    const { slip, turn } = EXPERT_STEERING;
    return care * (slip * speed * speed * curvature + turn * (curvature * speed - this.turning));
  }

  private get followBraking() {
    return this.inPack ? PACK.braking : FOLLOW_BRAKING;
  }

  private get edge() {
    return EDGE + (this.inPack ? PACK.edge : 0);
  }

  private cornerWithin(meters: number, distance: number) {
    const { spacing, nodes } = this.track, length = nodes.length * spacing;
    return this.corners.some((apex) => (apex * spacing - meters + length) % length < distance);
  }

  /** Lado de dentro da próxima curva (1 é a esquerda), ou 0 se não há uma por perto. */
  private insideOfNext(meters: number, distance: number) {
    const { spacing, nodes } = this.track, length = nodes.length * spacing;
    const corner = this.corners.find((apex) => (apex * spacing - meters + length) % length < distance);
    return corner === undefined ? 0 : Math.sign(nodes[corner].curvature);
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
    this.mistake = { ...NO_MISTAKE };
    if (random() < (1 - braking / 100) * 0.55) {
      const size = 0.4 + random() * 0.6;
      const late = random() < 0.35 + aggression / 200;
      const error = 0.14 * size * this.mistakeSize;
      this.mistake.pace = late ? 1 + error : 1 - error;
    }
    if (random() < (1 - steering / 100) * 0.45) {
      const outside = -Math.sign(this.track.nodes[corner].curvature);
      this.mistake.wide = outside * (1 + random() * 1.8) * this.mistakeSize;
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
    const low = -node.right + this.edge, high = node.left - this.edge;
    // Logo depois de passar, ainda não fecha a frente do jogador.
    // Se o jogador vem mais rápido, espera ele estar mais longe.
    const closing = opponent ? clamp(opponent.speed - speed, 0, 10) : 0;
    const beside = gap < CAR_LENGTH + 1.4 && gap > -CAR_LENGTH - 5 - closing * 1.5;
    const aggression = this.skills.aggression / 100;
    const craft = this.racer ? EXPERT : COMMON;
    if (opponent && delta > 0) {
      const moved = this.lastSeen === null ? 0 : clamp((opponent.lateral - this.lastSeen) / delta, -6, 6);
      this.drift += (moved - this.drift) * Math.min(1, delta * 8);
      this.lastSeen = opponent.lateral;
    }
    if (opponent && (beside || (gap > 0 && gap < 12 + aggression * 12 + Math.max(0, speed - opponent.speed) * 3))) {
      // Lado: o que já ocupa, se couber; senão, o que tem mais espaço.
      const room = (side: number) => (side > 0 ? high - opponent.lateral : opponent.lateral - low);
      if (!this.passingSide) {
        const inside = this.racer && !beside ? this.insideOfNext(here.meters, INSIDE_BEFORE) : 0;
        const mine = inside || Math.sign((beside ? this.lateral : offset) - opponent.lateral) || 1;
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
      if (gap > 0 && apart < craft.apart) {
        // Atrás dele e ainda sem espaço: guarda distância. Quem é agressivo chega mais perto.
        // Por dentro da curva o caminho é mais curto que o do centro da pista.
        const bend = nodes[Math.round(here.meters / spacing) % nodes.length].curvature * this.lateral;
        const distance = this.racer ? gap * (1 - clamp(bend, 0, 0.5)) : gap;
        const free = distance - CAR_LENGTH - (5 - aggression * 3.5);
        limit = free > 0 ? Math.sqrt(opponent.speed ** 2 + 2 * this.followBraking * free) : Math.max(gap > CAR_LENGTH + 0.8 ? 2.5 : 0, opponent.speed - (gap < CAR_LENGTH ? 1 : 2 - free));
      }
      // Espremido pelo outro carro e sem estar na frente: alivia antes de encostar.
      if (beside && gap > -COMMON.yieldMargin && apart < SQUEEZED) limit = Math.min(limit, Math.max(3, opponent.speed - 4));
      // Chegando lado a lado em uma curva sem estar na frente, cede e entra atrás.
      if (beside && gap > -craft.yieldMargin && this.cornerWithin(here.meters, craft.yieldBefore)) limit = Math.min(limit, Math.max(3, opponent.speed - 3));
    } else {
      this.passingSide = 0;
    }
    // Muda de lado aos poucos, como quem gira o volante com calma.
    const { curvature } = this.line;
    const bent = Math.max(curvature[ahead], curvature[Math.round(here.meters / spacing) % nodes.length]) > BENT;
    const step = (!beside && bent ? (this.inPack ? Math.min(craft.inCorner, PACK.inCorner) : craft.inCorner) : this.passingSide ? craft.changeLane : craft.returnToLine) * delta;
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

  /**
   * No meio do pelotão, `avoid` cuida de um carro só. Dos demais, aqui: não fecha
   * a porta em quem está ao lado e não anda mais rápido que quem está na frente.
   */
  private mindOthers(here: { meters: number }, ahead: number, speed: number, others: readonly Opponent[]) {
    if (!others.length) return Infinity;
    const { nodes, spacing } = this.track, length = nodes.length * spacing;
    const node = nodes[ahead], offset = this.lineOffset[ahead];
    let limit = Infinity;
    for (const other of others) {
      const gap = ((other.meters - here.meters + length * 1.5) % length) - length / 2;
      if (Math.abs(gap) < CAR_LENGTH + 1.4) {
        const side = Math.sign(this.lateral - other.lateral) || 1;
        const lane = clamp(other.lateral + side * CAR_ROOM, -node.right + this.edge, node.left - this.edge) - offset;
        this.shift = side > 0 ? Math.max(this.shift, lane) : Math.min(this.shift, lane);
        if (gap > -COMMON.yieldMargin && Math.abs(this.lateral - other.lateral) < SQUEEZED) limit = Math.min(limit, Math.max(3, other.speed - 3));
      } else if (gap > 0 && gap < 20 + speed * 1.2) {
        const across = Math.min(Math.abs(other.lateral - this.lateral), Math.abs(other.lateral - offset - this.shift));
        if (across > COMMON.apart) continue;
        const free = gap - CAR_LENGTH - 3;
        limit = Math.min(limit, free > 0 ? Math.sqrt(other.speed ** 2 + 2 * this.followBraking * free) : Math.max(2.5, other.speed - 2));
      }
    }
    return limit;
  }
}

/** Pontos mais lentos da linha, um por curva. */
function findCorners(maxSpeed: number[], reach: number, slow: number) {
  const count = maxSpeed.length, corners: number[] = [];
  maxSpeed.forEach((speed, i) => {
    if (speed > slow) return;
    for (let k = 1; k <= reach; k++) {
      if (maxSpeed[(i + k) % count] < speed || maxSpeed[(i - k + count) % count] <= speed) return;
    }
    corners.push(i);
  });
  return corners;
}
