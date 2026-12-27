import './TimingTower.css';
import { GapClock } from '../racing/gapClock';

// Tabela de tempos ao vivo, como na TV: quem está à frente e atrás do jogador,
// com a diferença em segundos de cada um para ele.

export interface TowerCar {
  id: string | number;
  name: string;
  colour: string;
  /** Metros desde a linha de largada. */
  meters: number;
  speedKmh: number;
}

/** Linhas na tela: dois à frente, o jogador e dois atrás. */
const ROWS = 5;
const PLAYER = 'voce';

export class TimingTower {
  readonly element = document.createElement('ol');
  private readonly clocks = new Map<string | number, GapClock>();
  private readonly rows: { item: HTMLLIElement; place: HTMLElement; name: HTMLElement; gap: HTMLElement }[];
  private now = 0;
  /** Segundos para o carro logo à frente e logo atrás do jogador; `null` sem carro ou com volta de diferença. */
  ahead: number | null = null;
  behind: number | null = null;

  constructor(private readonly trackLength: number) {
    this.element.className = 'timing-tower';
    this.element.hidden = true;
    this.rows = Array.from({ length: ROWS }, () => {
      const item = document.createElement('li');
      item.innerHTML = '<b></b><span></span><strong></strong>';
      this.element.append(item);
      return { item, place: item.querySelector('b')!, name: item.querySelector('span')!, gap: item.querySelector('strong')! };
    });
  }

  /** De volta ao grid: os tempos da corrida anterior não valem. */
  reset() {
    this.clocks.clear();
    this.now = 0;
    this.ahead = this.behind = null;
    this.element.hidden = true;
  }

  /** O relógio anda só com o jogo andando. */
  tick(deltaSeconds: number) {
    this.now += deltaSeconds;
  }

  /** Para o flashback: guarda a hora. O que foi visto depois só é apagado em `forgetFuture`. */
  remember(): () => void {
    const { now } = this;
    return () => { this.now = now; };
  }

  forgetFuture() {
    for (const clock of this.clocks.values()) clock.rewind(this.now);
  }

  hide() {
    this.ahead = this.behind = null;
    this.element.hidden = true;
  }

  /** `running` falso é o grid: a ordem aparece, ainda sem tempos. */
  update(player: Omit<TowerCar, 'id' | 'name'>, others: readonly TowerCar[], running: boolean) {
    this.element.hidden = others.length === 0;
    this.ahead = this.behind = null;
    if (!others.length) return;
    // Com um adversário só, a posição grande já diz quem está na frente.
    this.element.classList.toggle('is-duel', others.length === 1);
    const me: TowerCar = { ...player, id: PLAYER, name: 'Você' };
    const cars = [me, ...others].sort((a, b) => b.meters - a.meters);
    if (running) {
      for (const car of cars) {
        let clock = this.clocks.get(car.id);
        if (!clock) this.clocks.set(car.id, clock = new GapClock());
        clock.record(this.now, car.meters);
      }
    }
    const own = cars.indexOf(me);
    if (running) {
      this.ahead = own > 0 ? this.seconds(cars[own - 1], me) : null;
      this.behind = own < cars.length - 1 ? this.seconds(me, cars[own + 1]) : null;
    }
    const first = Math.max(0, Math.min(own - 2, cars.length - ROWS));
    this.rows.forEach(({ item, place, name, gap }, i) => {
      const car = cars[first + i];
      item.hidden = !car;
      if (!car) return;
      const side = car === me ? 'me' : first + i < own ? 'ahead' : 'behind';
      if (item.className !== side) item.className = side;
      item.style.setProperty('--car', car.colour);
      write(place, String(first + i + 1));
      write(name, car.name);
      write(gap, car === me || !running ? '' : side === 'ahead' ? `−${this.gap(car, me)}` : `+${this.gap(me, car)}`);
    });
  }

  private gap(leader: TowerCar, chaser: TowerCar) {
    const seconds = this.seconds(leader, chaser);
    return seconds === null ? `${Math.floor((leader.meters - chaser.meters) / this.trackLength)} V`
      : seconds.toFixed(1).replace('.', ',');
  }

  /** `null` com uma volta ou mais de diferença. */
  private seconds(leader: TowerCar, chaser: TowerCar): number | null {
    const metres = leader.meters - chaser.meters;
    if (metres >= this.trackLength) return null;
    // Perto da largada o da frente ainda não passou por ali depois das luzes: estima.
    const seconds = this.clocks.get(leader.id)?.since(this.now, chaser.meters)
      ?? metres / Math.max(chaser.speedKmh / 3.6, 20);
    // No flashback os carros aparecem entre dois instantes, e um empate daria um tempo negativo.
    return Math.max(0, seconds);
  }
}

function write(element: HTMLElement, text: string) {
  if (element.textContent !== text) element.textContent = text;
}
