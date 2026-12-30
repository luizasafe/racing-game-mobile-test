import * as THREE from 'three';

// O facho dos faróis do carro do jogador, à noite: uma única luz, sem sombra,
// para pesar pouco no celular. Os outros carros só acendem as lanternas.

export class Headlights {
  private readonly light = new THREE.SpotLight(0xf2f6ff, 900, 140, 0.6, 0.75, 1.5);

  constructor(scene: THREE.Scene) {
    this.light.visible = false;
    scene.add(this.light, this.light.target);
  }

  set visible(visible: boolean) {
    this.light.visible = visible;
  }

  /** Acompanha o carro: sai um pouco acima do capô e aponta para o asfalto à frente. */
  follow(position: THREE.Vector3, rotation: THREE.Quaternion) {
    if (!this.light.visible) return;
    this.light.position.set(0, 1.1, -1.6).applyQuaternion(rotation).add(position);
    this.light.target.position.set(0, -1.4, -30).applyQuaternion(rotation).add(position);
  }

  dispose() {
    this.light.dispose();
  }
}
