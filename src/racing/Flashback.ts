import type { VehicleBody, VehicleMemory } from '../physics/VehicleBody';

// Flashback: guarda os últimos segundos da corrida e devolve tudo (carros,
// posições e cronômetro) ao ponto que o jogador escolher.

/** Até onde dá para voltar, em segundos. */
const REACH_SECONDS = 10;
/** Vezes por corrida. */
export const FLASHBACKS = 3;
/** Intervalo entre os pontos guardados; entre dois deles, os carros são interpolados. */
const STEP_SECONDS = 0.05;
/** Com menos que isto guardado, não há para onde voltar. */
const LEAST_SECONDS = 1;
/** Ao abrir, a cena volta sozinha neste ritmo; com o controle, o jogador usa o outro. */
const AUTO_RATE = 2, MANUAL_RATE = 4;
/** Contagem antes de devolver o carro, em segundos. */
const COUNTDOWN = 3;

/** Recoloca um pedaço do jogo como estava quando foi guardado. */
export type Restore = () => void;

/** Tudo o que existia em um instante da corrida. */
export interface Moment {
  cars: readonly { body: VehicleBody; memory: VehicleMemory }[];
  /** Pilotos, cronômetro e posições: refeito a cada quadro enquanto o jogador escolhe. */
  restore: Restore;
  /** O que só muda quando ele confirma, porque apaga o que veio depois. */
  commit: Restore;
}

export interface FlashbackEvents {
  /** Parou, voltou a andar ou mudou de fase. */
  changed(): void;
  /** 3, 2, 1. */
  countdown(seconds: number): void;
  /** O jogador confirmou: esta volta passou a ser rebobinada. */
  committed(): void;
  /** Acabou a contagem: o carro é dele de novo. */
  resumed(): void;
}

export class Flashback {
  private phase: 'idle' | 'choosing' | 'countdown' = 'idle';
  /** Cada ponto com a hora em que foi guardado: em quadros lentos o intervalo entre eles varia. */
  private moments: { at: number; moment: Moment }[] = [];
  private clock = 0;
  private uses = FLASHBACKS;
  /** Hora escolhida, no mesmo relógio dos pontos guardados. */
  private cursor = 0;
  /** Volta sozinho até o jogador mexer na barra. */
  private auto = false;
  private count = 0;

  constructor(private readonly events: FlashbackEvents) {}

  /** Nova corrida: usos cheios e nada guardado. */
  reset() {
    this.uses = FLASHBACKS;
    this.forget();
  }

  /** O que passou não serve mais: começa a guardar de novo. */
  forget() {
    this.moments = [];
    if (this.phase === 'idle') return;
    this.phase = 'idle';
    this.events.changed();
  }

  get active() {
    return this.phase !== 'idle';
  }

  get choosing() {
    return this.phase === 'choosing';
  }

  get left() {
    return this.uses;
  }

  get ready() {
    return this.phase === 'idle' && this.uses > 0 && this.recorded >= LEAST_SECONDS;
  }

  /** Hora do último ponto guardado. */
  private get now() {
    return this.moments[this.moments.length - 1]?.at ?? 0;
  }

  private get recorded() {
    return this.moments.length ? this.now - this.moments[0].at : 0;
  }

  /** Segundos que o ponto escolhido fica atrás do agora. */
  get secondsBack() {
    return this.now - this.cursor;
  }

  /** De 0 (o mais longe que dá para voltar) a 1 (agora). */
  get share() {
    return this.recorded ? (this.cursor - this.moments[0].at) / this.recorded : 1;
  }

  /** Chame a cada quadro com o jogo andando. */
  record(delta: number, take: () => Moment) {
    this.clock += delta;
    // A folga mantém a média do intervalo quando ele não é múltiplo do quadro.
    if (this.moments.length && this.clock - this.now < STEP_SECONDS - delta / 2) return;
    this.moments.push({ at: this.clock, moment: take() });
    while (this.recorded > REACH_SECONDS) this.moments.shift();
  }

  /** Para o jogo e começa a voltar. */
  open() {
    if (!this.ready) return;
    this.phase = 'choosing';
    this.cursor = this.now;
    this.auto = true;
    this.events.changed();
  }

  /** O jogador arrastou a barra. */
  seek(share: number) {
    if (this.phase !== 'choosing') return;
    this.auto = false;
    this.move(this.moments[0].at + share * this.recorded);
  }

  confirm() {
    if (this.phase !== 'choosing') return;
    this.uses--;
    // Retoma de um ponto guardado, o mais perto do escolhido: só ali a física está completa.
    const index = this.indexAt(this.cursor), next = this.moments[index + 1];
    this.settle(next && next.at - this.cursor < this.cursor - this.moments[index].at ? index + 1 : index);
    this.events.committed();
  }

  /** Desiste: volta ao agora, sem gastar um uso. */
  cancel() {
    if (this.phase === 'choosing') this.settle(this.moments.length - 1);
  }

  private settle(index: number) {
    this.cursor = this.clock = this.moments[index].at;
    this.show();
    this.moments[index].moment.commit();
    this.moments.length = index + 1;
    this.phase = 'countdown';
    this.count = COUNTDOWN;
    this.events.changed();
    this.events.countdown(COUNTDOWN);
  }

  /** Chame a cada quadro enquanto `active`. `direction`: -1 volta, 1 avança, 0 parado. */
  update(delta: number, direction: number) {
    if (this.phase === 'choosing') {
      if (direction) this.auto = false;
      const rate = this.auto ? -AUTO_RATE : direction * MANUAL_RATE;
      this.move(this.cursor + rate * delta);
      this.show();
    } else if (this.phase === 'countdown') {
      const before = Math.ceil(this.count);
      this.count -= delta;
      const now = Math.ceil(this.count);
      if (this.count <= 0) {
        this.phase = 'idle';
        this.events.changed();
        this.events.resumed();
      } else if (now < before) this.events.countdown(now);
    }
  }

  private move(cursor: number) {
    this.cursor = Math.min(this.now, Math.max(this.moments[0].at, cursor));
  }

  /** O último ponto guardado até `time`. */
  private indexAt(time: number) {
    let index = this.moments.length - 1;
    while (index > 0 && this.moments[index].at > time) index--;
    return index;
  }

  private show() {
    const index = this.indexAt(this.cursor), { at, moment } = this.moments[index], next = this.moments[index + 1];
    const share = next ? (this.cursor - at) / (next.at - at) : 0;
    moment.restore();
    moment.cars.forEach(({ body, memory }, i) => {
      memory.restore();
      if (share) body.drawBetween(memory, next.moment.cars[i].memory, share);
    });
  }
}
