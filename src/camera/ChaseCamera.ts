import * as THREE from 'three';

const DISTANCE = 5.9;
const HEIGHT = 2.25;
const LOOK_AHEAD = 5;
const LOOK_HEIGHT = 0.95;
const FOV_STOPPED = 52;
const FOV_FAST = 64;
const FAST_KMH = 240;
/** Acima disto em um quadro, o carro foi reposicionado: a câmera corta direto. */
const TELEPORT = 12;

/**
 * Câmera de perseguição, baixa e próxima do carro.
 * Segue a direção com um pequeno atraso, que mostra a lateral nas curvas, e a
 * inclinação da pista; ignora a rolagem para o horizonte ficar estável.
 * A distância não depende da velocidade: a sensação vem do campo de visão.
 */
export class ChaseCamera {
  private readonly forward = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly lastPosition = new THREE.Vector3(Infinity, 0, 0);
  private yaw = 0;
  private pitch = 0;
  private speed = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  update(delta: number, position: THREE.Vector3, rotation: THREE.Quaternion, speedKmh: number, lookBack = false) {
    this.forward.set(0, 0, -1).applyQuaternion(rotation);
    const yaw = Math.atan2(-this.forward.x, -this.forward.z);
    const pitch = Math.asin(THREE.MathUtils.clamp(this.forward.y, -0.5, 0.5));
    const speed = Math.min(Math.abs(speedKmh) / FAST_KMH, 1);
    if (!(this.lastPosition.distanceTo(position) < TELEPORT)) {
      this.yaw = yaw; this.pitch = pitch; this.speed = speed;
    }
    this.lastPosition.copy(position);
    const turn = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.yaw += turn * (1 - Math.exp(-6 * delta));
    this.pitch += (pitch - this.pitch) * (1 - Math.exp(-4 * delta));
    this.speed += (speed - this.speed) * (1 - Math.exp(-2.5 * delta));

    const level = Math.cos(this.pitch);
    this.forward.set(-Math.sin(this.yaw) * level, Math.sin(this.pitch), -Math.cos(this.yaw) * level);
    // No retrovisor a câmera passa para a frente do carro e olha para trás.
    const facing = lookBack ? -1 : 1;
    this.camera.position.copy(position).addScaledVector(this.forward, -DISTANCE * facing);
    this.camera.position.y += HEIGHT;
    this.target.copy(position).addScaledVector(this.forward, LOOK_AHEAD * facing);
    this.target.y += LOOK_HEIGHT;
    this.camera.lookAt(this.target);

    const fov = FOV_STOPPED + (FOV_FAST - FOV_STOPPED) * this.speed;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
