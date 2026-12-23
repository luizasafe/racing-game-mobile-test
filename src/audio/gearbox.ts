// Câmbio sequencial de 6 marchas, só para o som, quando o carro não simula o motor
// (carro antigo e jogo pausado).

export const IDLE_RPM = 1100;
export const REDLINE_RPM = 7700;
const LAUNCH_RPM = 3200;
const FREE_REV_RPM = 4600;
const SHIFT_UP_RPM = 7500;
// Velocidade (km/h) em que cada marcha chega ao giro de troca.
const GEAR_TOPS_KMH = [48, 72, 95, 118, 141, 166];

export class Gearbox {
  rpm = IDLE_RPM;
  gear = 1;
  private lastSpeed = 0;

  /** Devolve +1 numa subida de marcha, -1 numa redução e 0 sem troca. */
  update(delta: number, speedKmh: number, throttle: number) {
    // Um salto de velocidade (reinício, pausa) não é uma troca de marcha.
    const jumped = Math.abs(speedKmh - this.lastSpeed) > 15;
    this.lastSpeed = speedKmh;
    const before = this.gear;
    while (this.gear < 6 && speedKmh > GEAR_TOPS_KMH[this.gear - 1]) this.gear++;
    while (this.gear > 1 && speedKmh < GEAR_TOPS_KMH[this.gear - 2] * 0.86) this.gear--;

    const wheelRpm = (SHIFT_UP_RPM * speedKmh) / GEAR_TOPS_KMH[this.gear - 1];
    let target = Math.max(IDLE_RPM, Math.min(REDLINE_RPM, wheelRpm));
    // Na largada a embreagem patina; parado, o motor sobe de giro livre.
    if (this.gear === 1 && throttle > 0.1) {
      target = Math.max(target, speedKmh < 3 ? FREE_REV_RPM : LAUNCH_RPM + wheelRpm * 0.55);
    }
    // Numa troca o giro muda quase na hora; fora dela, acompanha o motor.
    const rate = this.gear !== before ? 1000 : target > this.rpm ? 9 : 5;
    this.rpm += (target - this.rpm) * (1 - Math.exp(-rate * delta));
    return jumped ? 0 : Math.sign(this.gear - before);
  }
}
