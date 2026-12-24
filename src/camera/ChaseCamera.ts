import * as THREE from 'three';
import { ForwardG, lookAngle, turnTowards, type LookStick } from './cameraMotion';

const DISTANCE = 5.9;
const HEIGHT = 2.25;
const LOOK_AHEAD = 5;
const LOOK_HEIGHT = 0.95;
const FOV_STOPPED = 52;
const FOV_FAST = 64;
const FAST_KMH = 240;
/** Quanto a câmera recua por g de aceleração e avança por g de freada, em metros. */
const PULL_BACK = 1.1;
const CLOSE_IN = 0.6;
/** Acima disto em um quadro, o carro foi reposicionado: a câmera corta direto. */
const TELEPORT = 12;

/**
 * Câmera de perseguição, baixa e próxima do carro.
 * Segue a direção com um pequeno atraso, que mostra a lateral nas curvas, e a
 * inclinação da pista; ignora a rolagem para o horizonte ficar estável.
 * A velocidade é sentida no campo de visão; a aceleração, na distância: a
 * câmera fica para trás quando o carro arranca e chega perto quando ele freia.
 * O analógico direito do controle gira a vista em volta do carro.
 */
export class ChaseCamera {
  private readonly forward = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly lastPosition = new THREE.Vector3(Infinity, 0, 0);
  private yaw = 0;
  private pitch = 0;
  private speed = 0;
  private orbit = 0;
  private readonly forwardG = new ForwardG();

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  update(delta: number, position: THREE.Vector3, rotation: THREE.Quaternion, speedKmh: number, lookBack = false, stick: LookStick = { x: 0, y: 0 }) {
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

    this.orbit = turnTowards(this.orbit, lookAngle(stick), delta, 9);
    const g = this.forwardG.update(delta, speedKmh);
    // No botão de olhar para trás a vista corta direto; no analógico, ela gira.
    const orbit = lookBack ? Math.PI : this.orbit;
    const facing = Math.cos(orbit);
    const viewYaw = this.yaw - orbit;
    // A subida de quem olha para a frente é descida para quem olha para trás.
    const viewPitch = this.pitch * facing;
    const level = Math.cos(viewPitch);
    this.forward.set(-Math.sin(viewYaw) * level, Math.sin(viewPitch), -Math.cos(viewYaw) * level);
    // De lado ou para trás o recuo perde o sentido e some.
    const distance = DISTANCE + g * (g > 0 ? PULL_BACK : CLOSE_IN) * Math.max(0, facing);
    this.camera.position.copy(position).addScaledVector(this.forward, -distance);
    this.camera.position.y += HEIGHT;
    this.target.copy(position).addScaledVector(this.forward, LOOK_AHEAD);
    this.target.y += LOOK_HEIGHT;
    this.camera.lookAt(this.target);

    const fov = FOV_STOPPED + (FOV_FAST - FOV_STOPPED) * this.speed;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
