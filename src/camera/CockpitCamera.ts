import * as THREE from 'three';
import { DRIVER_EYE } from '../vehicles/Gt3Cockpit';

const FOV_STOPPED = 58;
const FOV_FAST = 64;
const FAST_KMH = 240;
/** Olhar um pouco abaixo do horizonte, para ver o painel. */
const PITCH = -0.085;
/** Quanto a cabeça vira para dentro da curva, em radianos. */
const LOOK_INTO_CORNER = 0.11;
/** Retrovisor: acima do teto, olhando por cima da asa traseira. */
const REAR_EYE = { x: 0, y: 1.55, z: 0.35 };

/**
 * Câmera nos olhos do piloto. Fica presa ao carro, como em um GT3 com o piloto
 * preso no cinto; a cabeça só cede poucos centímetros com a força das curvas e
 * das freadas.
 */
export class CockpitCamera {
  private readonly offset = new THREE.Vector3();
  private readonly look = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly turn = new THREE.Quaternion();
  private readonly sway = new THREE.Vector2();
  private speed = 0;
  private yaw = 0;
  private fast = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  /** `car` é o modelo já posicionado neste quadro. */
  update(delta: number, car: THREE.Object3D, speedKmh: number, steering: number, lookBack = false) {
    const speed = speedKmh / 3.6;
    const jump = Math.abs(speed - this.speed) > 15;
    const forwardG = delta > 0 && !jump ? THREE.MathUtils.clamp((speed - this.speed) / delta / 9.81, -2, 2) : 0;
    this.speed = speed;
    const quick = Math.min(1, Math.abs(speed) / 20);
    const ease = 1 - Math.exp(-5 * delta);
    this.sway.x += (-steering * quick * 0.022 - this.sway.x) * ease;
    this.sway.y += (forwardG * 0.014 - this.sway.y) * ease;
    this.yaw += (-steering * quick * LOOK_INTO_CORNER - this.yaw) * (1 - Math.exp(-3.5 * delta));
    this.fast += (Math.min(Math.abs(speedKmh) / FAST_KMH, 1) - this.fast) * (1 - Math.exp(-2.5 * delta));

    // Freando, o corpo vai para a frente (-z); na curva, para o lado de fora.
    this.offset.set(DRIVER_EYE.x + this.sway.x, DRIVER_EYE.y, DRIVER_EYE.z + this.sway.y);
    if (lookBack) this.offset.set(REAR_EYE.x, REAR_EYE.y, REAR_EYE.z);
    this.camera.position.copy(this.offset).applyQuaternion(car.quaternion).add(car.position);
    this.look.set(PITCH, lookBack ? Math.PI : this.yaw, 0);
    this.camera.quaternion.copy(car.quaternion).multiply(this.turn.setFromEuler(this.look));

    const fov = FOV_STOPPED + (FOV_FAST - FOV_STOPPED) * this.fast;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
