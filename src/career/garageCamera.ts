import * as THREE from 'three';

const DISTANCE = 6.9, HEIGHT = 1.75, FOV = 38;
/** Balanço lento em torno da frente do carro, em radianos. */
const FROM = 0.75, SWING = 0.45, SPEED = 0.22;
/** O menu cobre a esquerda da tela: o carro fica à direita, em metros. */
const ASIDE = 1.75;
const target = new THREE.Vector3(), side = new THREE.Vector3();
let clock = 0;

/** Câmera da garagem: mostra o carro parado de frente, um pouco de lado. */
export function garageView(delta: number, camera: THREE.PerspectiveCamera, car: THREE.Object3D) {
  clock += delta;
  const angle = FROM + Math.sin(clock * SPEED) * SWING;
  target.set(0, 0.55, 0).applyQuaternion(car.quaternion).add(car.position);
  camera.position.set(Math.sin(angle) * DISTANCE, HEIGHT, -Math.cos(angle) * DISTANCE).applyQuaternion(car.quaternion).add(car.position);
  camera.lookAt(target);
  camera.position.sub(side.set(ASIDE, 0, 0).applyQuaternion(camera.quaternion));
  if (camera.fov !== FOV) {
    camera.fov = FOV;
    camera.updateProjectionMatrix();
  }
}
