import { PLAYER } from '../career/championship';
import { SECTORS } from './SectorClock';

// A classificação do campeonato, como na F1: Q1, Q2 e Q3 com relógio, eliminação e
// carros na pista. Todos saem de um box só da tela e aparecem embalados antes da linha.
// Com o jogador no box, os rivais andam só na conta; com ele na pista, quem anda é o
// carro de verdade (`cars`), e o tempo que vale é o que ele fizer ali. Uma volta pode
// começar de um jeito e terminar do outro.

/** Quantos passam de cada parte; no Q3 todos brigam pela pole. */
const ADVANCE = [7, 4, 0];
/** Duração de cada parte, em segundos. */
const DURATION = [360, 300, 240];
/** Em pista de volta mais longa que esta, em segundos, a sessão cresce junto, para todos marcarem tempo. */
const USUAL_LAP = 105;
/** Rivais na pista ao mesmo tempo: menos que na corrida, para sobrar pista (e quadros por segundo). */
const MAX_OUT = 4;
/** Voltas que um rival tenta em cada parte. */
const MAX_LAPS = 3;
/** Espera entre duas saídas e descanso no box entre duas voltas, em segundos: o menor e o maior. */
const DEPARTURE = [7, 16], REST = [25, 55];
/** Ninguém aparece com outro carro a menos que isto, em metros. */
const CLEAR = 260;
/** Depois da volta o rival some só a esta distância do jogador, e nunca antes destes segundos. */
const VANISH = 320, COOLDOWN = 7;
/** Passo da conta quando o tempo é adiantado, em segundos. */
const STEP = 0.25;
/** O jogador espera no máximo isto por um espaço livre, em segundos. */
const LONGEST_WAIT = 60;

export type PilotState = 'box' | 'leaving' | 'fast' | 'returning' | 'out';
export type SectorColour = 'purple' | 'green' | 'yellow';

/** Os carros de verdade dos rivais, enquanto o jogador está na pista. */
export interface SessionCars {
  send(name: string, meters: number, speed: number | null): void;
  recall(name: string): void;
  /** Metros desde a linha, na conta de quando ele saiu. */
  metersOf(name: string): number;
}

/** Quanto da volta, em tempo (0 a 1), já passou em cada ponto da pista. */
export interface LapPace {
  length: number;
  metersAt(share: number): number;
  shareAt(meters: number): number;
  speedAt(meters: number, lapMs: number): number;
}

/** Monta o ritmo da volta a partir das velocidades do traçado: devagar nas curvas, rápido nas retas. */
export function lapPace(maxSpeed: readonly number[], spacing: number): LapPace {
  const count = maxSpeed.length, speeds = [...maxSpeed];
  // O traçado já conta a freada; a retomada, que perde força com a velocidade, falta. Duas voltas, para a emenda.
  for (let k = 1; k < count * 2; k++) {
    const i = k % count, before = speeds[(k - 1) % count];
    speeds[i] = Math.min(speeds[i], Math.sqrt(before * before + 2 * Math.max(0.3, 8 * (1 - before / 78)) * spacing));
  }
  const shares = [0];
  for (let i = 0; i < count; i++) shares.push(shares[i] + spacing / speeds[i]);
  const total = shares[count], length = count * spacing;
  for (let i = 0; i <= count; i++) shares[i] /= total;
  const wrap = (value: number, size: number) => ((value % size) + size) % size;
  return {
    length,
    shareAt(meters) {
      const at = wrap(meters, length) / spacing, i = Math.min(count - 1, Math.floor(at));
      return Math.floor(meters / length) + shares[i] + (shares[i + 1] - shares[i]) * (at - i);
    },
    metersAt(share) {
      const part = wrap(share, 1);
      let low = 0, high = count;
      while (high - low > 1) { const middle = (low + high) >> 1; if (shares[middle] <= part) low = middle; else high = middle; }
      return (Math.floor(share) + (low + (part - shares[low]) / (shares[low + 1] - shares[low])) / count) * length;
    },
    speedAt(meters, lapMs) {
      return speeds[Math.floor(wrap(meters, length) / spacing) % count] * total * 1000 / lapMs;
    },
  };
}

interface Pilot {
  name: string;
  state: PilotState;
  bestMs: number | null;
  /** Setores da melhor volta e o melhor que ele fez em cada um nesta parte. */
  sectors: number[];
  bestSectors: number[];
  laps: number;
  /** Segundos até poder sair de novo. */
  rest: number;
  /** Volta em andamento. */
  meters: number;
  /** Segundos desde a linha. */
  elapsed: number;
  lapMs: number;
  splits: number[];
  /** A volta em andamento abriu antes do zero. */
  valid: boolean;
  /** Metros das voltas já fechadas, que o carro de verdade continua somando. */
  offset: number;
  cooldown: number;
}

export interface SessionRow {
  name: string;
  state: PilotState;
  bestMs: number | null;
  gapMs: number | null;
  sectors: SectorColour[];
}

type Phase = 'off' | 'running' | 'over' | 'done';

export class KnockoutQualifying {
  phase: Phase = 'off';
  /** 0 é o Q1. */
  part = 0;
  clock = 0;
  /** O jogador está com uma volta aberta, que vale mesmo depois do zero. */
  playerLap = false;
  private pilots: Pilot[] = [];
  /** Quem já caiu, na ordem do grid. */
  private eliminated: Pilot[] = [];
  private sectorBest: number[] = [];
  private nextDeparture = 0;
  private cars: SessionCars | null = null;
  private stretch = 1;

  constructor(
    private pace: LapPace,
    /** Onde começam os setores e de onde os carros aparecem, em metros antes da linha. */
    private readonly track: { sectorStarts: readonly number[]; runUp: number },
    private readonly random = Math.random,
  ) {}

  /** O tempo de uma volta de cada rival, sorteado a cada tentativa. */
  private drawLap: (name: string) => number = () => 0;

  start(rivals: readonly string[], drawLap: (name: string) => number, pace: LapPace) {
    this.pace = pace;
    this.drawLap = drawLap;
    this.stretch = Math.max(1, Math.min(...rivals.map(drawLap)) / 1000 / USUAL_LAP);
    this.eliminated = [];
    this.pilots = [PLAYER, ...rivals].map((name) => ({
      name, state: 'box', bestMs: null, sectors: [], bestSectors: [], laps: 0, rest: 0,
      meters: 0, elapsed: 0, lapMs: 0, splits: [], valid: false, offset: 0, cooldown: 0,
    }));
    this.cars = null;
    this.begin(0);
  }

  stop() {
    this.phase = 'off';
    this.cars = null;
    this.playerLap = false;
  }

  get active() {
    return this.phase !== 'off';
  }

  get name() {
    return `Q${this.part + 1}`;
  }

  /** Quantos passam desta parte; 0 no Q3. */
  get advancing() {
    return ADVANCE[this.part];
  }

  private get player() {
    return this.pilots.find(({ name }) => name === PLAYER);
  }

  /** O jogador ainda disputa a sessão. */
  get playerIn() {
    return !!this.player;
  }

  private begin(part: number) {
    this.part = part;
    this.clock = Math.round(DURATION[part] * this.stretch / 30) * 30;
    this.phase = 'running';
    this.playerLap = false;
    this.sectorBest = Array<number>(SECTORS).fill(Infinity);
    this.nextDeparture = 3;
    for (const pilot of this.pilots) Object.assign(pilot, { state: 'box', bestMs: null, sectors: [], bestSectors: Array<number>(SECTORS).fill(Infinity), laps: 0, rest: 0 });
  }

  /** O próximo passo depois do fim de uma parte. Sem o jogador, o resto é só calculado. */
  next() {
    if (this.phase !== 'over') return;
    this.begin(this.part + 1);
    if (!this.playerIn) this.skipSession();
  }

  /** Calcula tudo o que falta, quando o jogador já caiu. */
  private skipSession() {
    while (this.active && this.phase !== 'done') {
      if (this.phase === 'over') this.begin(this.part + 1);
      this.finishPart();
    }
  }

  /** Adianta até o fim da parte. */
  finishPart() {
    if (this.phase !== 'running' || this.cars) return;
    while (this.phase === 'running') this.update(STEP, null);
  }

  /** `player` são os metros do jogador na pista, ou nulo com ele no box. */
  update(delta: number, player: number | null) {
    if (this.phase !== 'running') return;
    this.clock = Math.max(0, this.clock - delta);
    this.nextDeparture -= delta;
    for (const pilot of this.pilots) if (pilot.name !== PLAYER) this.drive(pilot, delta, player);
    if (this.clock > 0) this.depart(player);
    else if (player === null && this.pilots.every(({ state }) => state === 'box' || state === 'returning')) this.closePart();
  }

  private drive(pilot: Pilot, delta: number, player: number | null) {
    if (pilot.state === 'box') { pilot.rest -= delta; return; }
    const { length } = this.pace, before = pilot.meters;
    const after = this.cars ? this.cars.metersOf(pilot.name) - pilot.offset : this.pace.metersAt(this.pace.shareAt(before) + delta * 1000 / pilot.lapMs);
    /** Segundos entre passar por um ponto e o fim deste quadro. */
    const since = (meters: number) => (after > before ? delta * (after - meters) / (after - before) : 0);
    pilot.elapsed += delta;
    pilot.cooldown -= delta;
    pilot.meters = after;
    if (pilot.state === 'leaving') {
      if (after < 0) return;
      // Cruzou a linha depois do zero: a volta não abre.
      if (this.clock <= 0) return this.toBox(pilot, player);
      this.openLap(pilot, since(0));
    } else {
      const next = this.track.sectorStarts[pilot.splits.length + 1];
      if (next !== undefined && before < next && after >= next) pilot.splits.push((pilot.elapsed - since(next)) * 1000);
      if (after >= length) {
        const over = since(length);
        if (pilot.valid) {
          this.record(pilot, (pilot.elapsed - over) * 1000, pilot.splits);
          pilot.laps++;
        }
        pilot.meters -= length;
        if (this.cars) pilot.offset += length;
        if (this.clock <= 0) return this.toBox(pilot, player);
        this.openLap(pilot, over);
        pilot.state = 'returning';
        pilot.cooldown = COOLDOWN;
        return;
      }
      if (pilot.state === 'returning' && pilot.cooldown <= 0) this.toBox(pilot, player);
    }
  }

  private openLap(pilot: Pilot, elapsed: number) {
    pilot.state = 'fast';
    pilot.elapsed = elapsed;
    pilot.splits = [];
    pilot.valid = true;
  }

  /** Some da pista, a menos que o jogador esteja perto o bastante para ver: aí segue andando. */
  private toBox(pilot: Pilot, player: number | null = null) {
    if (player !== null && this.apart(pilot.meters, player) < VANISH) {
      if (pilot.state !== 'returning') { pilot.state = 'returning'; pilot.cooldown = 0; pilot.valid = false; }
      return;
    }
    this.cars?.recall(pilot.name);
    pilot.state = 'box';
    pilot.rest = this.between(REST);
  }

  private between([low, high]: number[]) {
    return low + (high - low) * this.random();
  }

  private record(pilot: Pilot, ms: number, splits: readonly number[]) {
    // Cortada pela metade ao trocar de box para pista, uma volta sem todos os setores ainda vale; só fica sem as cores.
    const times = splits.length === SECTORS - 1 ? [...splits, ms].map((end, i, ends) => end - (ends[i - 1] ?? 0)) : [];
    times.forEach((time, i) => {
      pilot.bestSectors[i] = Math.min(pilot.bestSectors[i], time);
      this.sectorBest[i] = Math.min(this.sectorBest[i], time);
    });
    if (pilot.bestMs !== null && ms >= pilot.bestMs) return;
    pilot.bestMs = Math.round(ms);
    pilot.sectors = times;
  }

  /** Quem está na pista, com os metros de cada um. */
  private get running() {
    return this.pilots.filter(({ name, state }) => name !== PLAYER && state !== 'box');
  }

  /** Distância entre dois pontos da pista, pelo lado mais curto. */
  private apart(a: number, b: number) {
    const { length } = this.pace, ahead = (((a - b) % length) + length) % length;
    return Math.min(ahead, length - ahead);
  }

  private clear(player: number | null) {
    const at = -this.track.runUp;
    const others = this.running.map(({ meters }) => meters);
    if (player !== null) others.push(player);
    return others.every((meters) => this.apart(meters, at) > CLEAR);
  }

  private depart(player: number | null) {
    if (this.nextDeparture > 0 || this.running.length >= MAX_OUT || !this.clear(player)) return;
    // Sem tempo de chegar à linha, ninguém mais sai.
    if (this.clock < this.track.runUp / 45) return;
    const ready = this.pilots.filter(({ name, state, rest, laps }) => name !== PLAYER && state === 'box' && rest <= 0 && laps < MAX_LAPS);
    if (!ready.length) return;
    const fewest = Math.min(...ready.map(({ laps }) => laps)), first = ready.filter(({ laps }) => laps === fewest);
    const pilot = first[Math.floor(this.random() * first.length)];
    Object.assign(pilot, { state: 'leaving', meters: -this.track.runUp, elapsed: 0, lapMs: this.drawLap(pilot.name), splits: [], valid: false, offset: 0 });
    this.cars?.send(pilot.name, pilot.meters, null);
    this.nextDeparture = this.between(DEPARTURE);
  }

  /**
   * O jogador quer sair: espera, com o relógio andando, um espaço sem ninguém por perto.
   * `false` quando o tempo acabou antes.
   */
  waitForGap() {
    for (let waited = 0; waited < LONGEST_WAIT && !this.clear(null); waited += STEP) {
      if (this.phase !== 'running') return false;
      // Ninguém mais aparece na frente dele enquanto ele espera.
      this.nextDeparture = Math.max(this.nextDeparture, STEP * 2);
      this.update(STEP, null);
    }
    return this.canLeave;
  }

  /** Ainda dá tempo de chegar à linha antes do zero. */
  get canLeave() {
    return this.phase === 'running' && this.playerIn && this.clock > this.track.runUp / 45;
  }

  /** O jogador entrou na pista: quem está dando volta ganha carro de verdade. */
  playerOut(cars: SessionCars) {
    this.cars = cars;
    this.playerLap = false;
    this.nextDeparture = Math.max(this.nextDeparture, 6);
    this.player!.state = 'leaving';
    for (const pilot of this.running) {
      pilot.offset = 0;
      cars.send(pilot.name, pilot.meters, this.pace.speedAt(pilot.meters, pilot.lapMs));
    }
  }

  /** O jogador cruzou a linha embalado. `false` se foi depois do zero: a volta não abre. */
  playerCrossed() {
    this.playerLap = this.clock > 0;
    if (this.playerLap) this.player!.state = 'fast';
    return this.playerLap;
  }

  /** Volta do jogador, com os tempos de cada setor. Devolve o lugar dele. */
  playerFinished(ms: number, sectors: readonly number[]) {
    let sum = 0;
    this.record(this.player!, ms, sectors.slice(0, -1).map((time) => sum += time));
    this.player!.laps++;
    this.playerLap = this.clock > 0;
    return this.place;
  }

  /** O jogador voltou ao box. */
  playerBack() {
    this.cars = null;
    this.playerLap = false;
    if (this.player) this.player.state = 'box';
  }

  private get ranked() {
    // Sem tempo, fica atrás, na ordem de antes.
    return [...this.pilots].sort((a, b) => (a.bestMs ?? Infinity) - (b.bestMs ?? Infinity) || 0);
  }

  /** Lugar do jogador nesta parte, de 1 em diante; nulo sem tempo. */
  get place() {
    return this.player?.bestMs ? this.ranked.indexOf(this.player) + 1 : null;
  }

  /** O tempo que hoje separa quem passa de quem cai; nulo no Q3 ou enquanto falta gente com tempo. */
  get cutMs() {
    return this.advancing ? this.ranked[this.advancing - 1].bestMs : null;
  }

  private closePart() {
    const order = this.ranked;
    for (const pilot of this.pilots) pilot.state = 'box';
    if (this.advancing) {
      this.pilots = order.slice(0, this.advancing);
      const cut = order.slice(this.advancing);
      for (const pilot of cut) pilot.state = 'out';
      this.eliminated.unshift(...cut);
      this.phase = 'over';
    } else {
      this.pilots = order;
      this.phase = 'done';
    }
  }

  /** A tabela: quem está nesta parte e, embaixo, quem já caiu. */
  get rows(): SessionRow[] {
    const order = [...this.ranked, ...this.eliminated], first = order[0]?.bestMs ?? null;
    return order.map(({ name, state, bestMs, sectors, bestSectors }) => ({
      name, state, bestMs,
      gapMs: bestMs !== null && first !== null && state !== 'out' ? bestMs - first : null,
      sectors: sectors.map((ms, i) => (state !== 'out' && ms <= this.sectorBest[i] ? 'purple' : ms <= bestSectors[i] ? 'green' : 'yellow')),
    }));
  }

  /** Onde está cada rival que anda na pista, para o mapa do box. */
  get dots() {
    return this.running.map(({ name, meters }) => ({ name, meters: ((meters % this.pace.length) + this.pace.length) % this.pace.length }));
  }

  /** O grid, da pole ao último. Vale depois do Q3. */
  get grid() {
    return [...this.pilots, ...this.eliminated].map(({ name }) => name);
  }
}
