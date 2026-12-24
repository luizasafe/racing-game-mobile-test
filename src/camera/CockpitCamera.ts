import * as THREE from 'three';
import { DRIVER_EYE } from '../vehicles/Gt3Cockpit';
import { ForwardG, lookAngle, type LookStick } from './cameraMotion';

const FOV_STOPPED = 58;
const FOV_FAST = 64;
const FAST_KMH = 240;
/** Olhar um pouco abaixo do horizonte, para ver o painel. */
const PITCH = -0.085;
/** Quanto a cabeça vira para dentro da curva, em radianos. */
const LOOK_INTO_CORNER = 0.11;
/** Quanto o analógico consegue virar a cabeça; além de `BEHIND` vale o retrovisor. */
const HEAD_LIMIT = 1.75;
const BEHIND = 2.5;
/** Quanto a cabeça cede por g, em metros: para trás acelerando, para a frente freando. */
const HEAD_PUSH = 0.045;
/** Retrovisor: acima do teto, olhando por cima da asa traseira. */
const REAR_EYE = { x: 0, y: 1.55, z: 0.35 };

/** O analógico aponta para trás: a vista é a do retrovisor. */
export const stickLooksBack = (stick: LookStick) => Math.abs(lookAngle(stick)) > BEHIND;

/**
 * Câmera nos olhos do piloto. Fica presa ao carro, como em um GT3 com o piloto
 * preso no cinto; a cabeça só cede poucos centímetros com a força das curvas e
 * das freadas.
 */
export class CockpitCamera {
  /** Olhos do piloto do carro em uso. */
  eye: { x: number; y: number; z: number } = DRIVER_EYE;
  private readonly offset = new THREE.Vector3();
  private readonly look = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly turn = new THREE.Quaternion();
  private readonly sway = new THREE.Vector2();
  private readonly forwardG = new ForwardG();
  private head = 0;
  private yaw = 0;
  private fast = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  /** `car` é o modelo já posicionado neste quadro. */
  update(delta: number, car: THREE.Object3D, speedKmh: number, steering: number, lookBack = false, stick: LookStick = { x: 0, y: 0 }) {
    const speed = speedKmh / 3.6;
    const g = this.forwardG.update(delta, speedKmh);
    const target = lookBack ? 0 : THREE.MathUtils.clamp(lookAngle(stick), -HEAD_LIMIT, HEAD_LIMIT);
    this.head += (target - this.head) * (1 - Math.exp(-10 * delta));
    const quick = Math.min(1, Math.abs(speed) / 20);
    const ease = 1 - Math.exp(-5 * delta);
    this.sway.x += (-steering * quick * 0.022 - this.sway.x) * ease;
    this.sway.y += (g * HEAD_PUSH - this.sway.y) * ease;
    this.yaw += (-steering * quick * LOOK_INTO_CORNER - this.yaw) * (1 - Math.exp(-3.5 * delta));
    this.fast += (Math.min(Math.abs(speedKmh) / FAST_KMH, 1) - this.fast) * (1 - Math.exp(-2.5 * delta));

    // Freando, o corpo vai para a frente (-z); na curva, para o lado de fora.
    this.offset.set(this.eye.x + this.sway.x, this.eye.y, this.eye.z + this.sway.y);
    if (lookBack) this.offset.set(REAR_EYE.x, REAR_EYE.y, REAR_EYE.z);
    this.camera.position.copy(this.offset).applyQuaternion(car.quaternion).add(car.position);
    this.look.set(PITCH, lookBack ? Math.PI : this.yaw - this.head, 0);
    this.camera.quaternion.copy(car.quaternion).multiply(this.turn.setFromEuler(this.look));

    const fov = FOV_STOPPED + (FOV_FAST - FOV_STOPPED) * this.fast;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
