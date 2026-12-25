import type { DrivingInput } from '../physics/VehicleBody';

// Freio e ré no mesmo botão: andando, ele freia; com o carro parado, dá ré.

/** Até esta velocidade para a frente, em km/h, o carro conta como parado. */
const STOPPED_KMH = 1.5;
/** Abaixo da velocidade máxima da ré: rodando de costas mais rápido que isto, o botão freia. */
const REVERSE_KMH = 28;
/** Quem freou até parar e segue segurando espera isto, em segundos, antes da ré. */
const HOLD_SECONDS = 0.4;

export class BrakeReverse {
  private phase: 'released' | 'braking' | 'reversing' | 'ignored' = 'released';
  private stoppedFor = 0;

  /** Troca o freio pela ré em `input` quando for a hora. `held`: o jogo segura o carro, como nas luzes de largada. */
  apply(input: DrivingInput, speedKmh: number, delta: number, held: boolean) {
    if (held) {
      // Um freio que já vinha apertado do grid não vira ré quando as luzes apagam.
      this.phase = 'ignored';
      return;
    }
    if (!input.brake) {
      this.phase = 'released';
      return;
    }
    const canReverse = speedKmh < STOPPED_KMH && speedKmh > -REVERSE_KMH && !input.accelerate;
    if (this.phase === 'released') {
      this.phase = canReverse ? 'reversing' : 'braking';
      this.stoppedFor = 0;
    } else if (this.phase === 'braking') {
      this.stoppedFor = canReverse ? this.stoppedFor + delta : 0;
      if (this.stoppedFor >= HOLD_SECONDS) this.phase = 'reversing';
    }
    if (this.phase !== 'reversing' || input.accelerate) return;
    input.brake = false;
    input.reverse = true;
  }
}
