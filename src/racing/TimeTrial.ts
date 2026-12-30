import type { Gt3Vehicle } from '../physics/Gt3Vehicle';
import type { DrivingInput, VehicleState } from '../physics/VehicleBody';
import type { Track } from '../tracks/Track';
import { TRACK } from '../tracks/trackConfigs';
import type { LapSnapshot } from './LapTimer';
import type { RacingLine } from './racingLine';
import { RivalDriver } from './RivalDriver';

// Tomada de tempo: uma volta lançada. O carro vem sozinho pela reta dos boxes,
// entrega o comando na linha de largada e retoma quando a volta termina.

/** Velocidade em que ele aparece ali, em m/s: a saída da última curva. */
const ROLLING_SPEED = 170 / 3.6;
/** O piloto automático anda um pouco abaixo do limite, para chegar sempre igual. */
const PACE = 0.96;
/** Contagem regressiva antes de entregar o carro, em segundos. */
const COUNTDOWN = 3;
/** Depois da volta, o tempo fica na tela por este tanto, em segundos. */
const SHOW_SECONDS = 4;
const BRAKE: DrivingInput = { left: false, right: false, accelerate: false, brake: true, reverse: false };

type Phase = 'off' | 'waiting' | 'approach' | 'lap' | 'done' | 'over';

export interface TimeTrialEvents {
  /** Contagem para assumir o carro: 3, 2, 1. */
  countdown(seconds: number): void;
  /** Cruzou a linha: o carro é do jogador e o tempo vale. */
  takeOver(): void;
  finished(lapMs: number): void;
  /** O tempo já ficou na tela; hora de sair da pista. */
  over(): void;
}

export class TimeTrial {
  private phase: Phase = 'off';
  private readonly driver: RivalDriver;
  /** Hora combinada com o amigo, em `performance.now()`; 0 é já. */
  private at = 0;
  private counted = COUNTDOWN + 1;
  private shown = 0;

  constructor(
    private readonly track: Track,
    private readonly line: RacingLine,
    private readonly vehicle: Gt3Vehicle,
    private readonly events: TimeTrialEvents,
  ) {
    this.driver = new RivalDriver(track, line);
    this.driver.skills = { steering: 100, braking: 100, aggression: 0 };
    this.driver.pace = PACE;
  }

  get active() {
    return this.phase !== 'off';
  }

  /** O carro anda sem o jogador. */
  get driving() {
    return this.active && this.phase !== 'lap';
  }

  /** Começa uma tomada; em seguida, `place` põe o carro na reta. */
  start(at = 0) {
    this.phase = 'waiting';
    this.at = at;
    this.counted = COUNTDOWN + 1;
  }

  stop() {
    this.phase = 'off';
  }

  /** Leva o carro para antes da linha, parado ou já embalado. */
  place(rolling = false) {
    this.driver.reset();
    const { points } = this.line, index = points.length - Math.round(TRACK.runUp / this.track.spacing);
    const from = points[index], to = points[index + 2];
    // Apontado para onde o traçado vai, e não para o meio da pista: sem isso ele sai corrigindo o volante.
    const yaw = Math.atan2(from.x - to.x, from.z - to.z);
    this.vehicle.placeAt({ ...this.driver.spotAhead(-TRACK.runUp), yaw }, rolling ? (TRACK.runUpSpeed ? TRACK.runUpSpeed / 3.6 : ROLLING_SPEED) : 0);
  }

  /** Comandos do piloto automático; `null` quando quem dirige é o jogador. Chame antes de a física andar. */
  drive(delta: number, state: VehicleState): DrivingInput | null {
    if (!this.driving) return null;
    if (this.phase === 'waiting') {
      if (performance.now() < this.at) return BRAKE;
      this.phase = 'approach';
      this.place(true);
      state = this.vehicle.read();
    }
    return this.phase === 'over' ? BRAKE : this.driver.update(delta, state, null);
  }

  /** Chame depois de o cronômetro andar. `meters` conta da linha: negativo antes dela. */
  update(delta: number, lap: LapSnapshot, meters: number, speedKmh: number) {
    if (this.phase === 'approach') {
      if (lap.lap > 0) {
        this.phase = 'lap';
        this.events.takeOver();
        return;
      }
      const left = Math.ceil(Math.max(0, -meters) / Math.max(speedKmh / 3.6, 10));
      if (left > 0 && left < this.counted) {
        this.counted = left;
        this.events.countdown(left);
      }
    } else if (this.phase === 'lap' && lap.lap > 1 && lap.lastLapMs !== null) {
      this.phase = 'done';
      this.shown = 0;
      this.driver.reset();
      this.events.finished(lap.lastLapMs);
    } else if (this.phase === 'done') {
      this.shown += delta;
      if (this.shown < SHOW_SECONDS) return;
      this.phase = 'over';
      this.events.over();
    }
  }
}
