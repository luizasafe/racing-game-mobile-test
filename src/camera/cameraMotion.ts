import * as THREE from 'three';

/** Analógico direito: -1 a 1, com `x` para a direita e `y` para baixo. */
export interface LookStick { x: number; y: number }

/** Folga e curso, em quanto do analógico, até a vista chegar aonde ele aponta. */
const DEAD_ZONE = 0.2;
const FULL = 0.75;

/** Para onde o analógico manda olhar: 0 é em frente, positivo à direita, ±π atrás. */
export function lookAngle({ x, y }: LookStick) {
  const amount = THREE.MathUtils.clamp((Math.hypot(x, y) - DEAD_ZONE) / (FULL - DEAD_ZONE), 0, 1);
  return amount === 0 ? 0 : Math.atan2(x, -y) * amount;
}

/** Leva `angle` para `target` pelo caminho mais curto, com suavidade. */
export function turnTowards(angle: number, target: number, delta: number, rate: number) {
  const turn = Math.atan2(Math.sin(target - angle), Math.cos(target - angle));
  const next = angle + turn * (1 - Math.exp(-rate * delta));
  return Math.atan2(Math.sin(next), Math.cos(next));
}

/**
 * Aceleração do carro para a frente, em g, suavizada: positiva acelerando,
 * negativa freando. É o que faz a câmera recuar e avançar.
 */
export class ForwardG {
  value = 0;
  private speed = 0;

  update(delta: number, speedKmh: number) {
    const speed = speedKmh / 3.6;
    // Salto grande demais em um quadro é o carro sendo reposicionado.
    const jump = Math.abs(speed - this.speed) > 15;
    if (jump) this.value = 0;
    else if (delta > 0) {
      // A física anda em passos fixos: a média absorve os quadros sem passo ou com dois.
      const raw = THREE.MathUtils.clamp((speed - this.speed) / delta / 9.81, -6, 6);
      this.value += (raw - this.value) * (1 - Math.exp(-4 * delta));
    }
    this.speed = speed;
    return THREE.MathUtils.clamp(this.value, -2, 1.2);
  }
}
