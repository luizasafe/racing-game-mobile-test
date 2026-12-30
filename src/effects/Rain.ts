import * as THREE from 'three';
import { NOT_IN_MIRRORS } from '../graphics/layers';

/** Gotas em volta da câmera: as que saem de um lado da caixa voltam pelo outro. */
const DROPS = 1500;
const BOX = { x: 26, y: 13, z: 26 };
const FALL_SPEED = 10;
const WIND = { x: 1.6, z: 0.9 };
/** Tempo de exposição do risco, em segundos: quanto mais rápido, mais comprido. */
const STREAK_SECONDS = 0.03;
/** Salto de câmera maior que isto (m/s) é troca de câmera ou reinício. */
const JUMP_SPEED = 130;

const vertexShader = /* glsl */ `
  attribute vec3 seed;
  uniform vec3 box;
  uniform vec3 fallen;
  uniform vec3 streak;
  uniform vec2 clear;
  varying float vAlpha;
  varying float vSide;
  void main() {
    vec3 place = mod(seed * box + fallen - cameraPosition, box) - box * 0.5;
    vec3 world = place + cameraPosition;
    vec4 tail = viewMatrix * vec4(world, 1.0), head = viewMatrix * vec4(world + streak, 1.0);
    vec4 here = mix(tail, head, position.y);
    // Largura sempre de frente para a câmera e nunca mais fina que um ponto da tela.
    vec2 along = head.xy / -min(head.z, -0.1) - tail.xy / -min(tail.z, -0.1);
    vec2 across = length(along) > 1e-5 ? normalize(vec2(-along.y, along.x)) : vec2(1.0, 0.0);
    here.xy += across * position.x * max(0.005, -here.z * 0.0014);
    float distance = length(place.xz);
    // Perto demais a gota viraria uma barra na tela; de dentro do carro, ela cairia na cabine.
    vAlpha = smoothstep(clear.x, clear.y, distance) * (1.0 - smoothstep(box.x * 0.34, box.x * 0.5, distance));
    vAlpha *= 0.62 * (0.5 + 0.5 * seed.x);
    vSide = position.x;
    gl_Position = max(tail.z, head.z) > -0.4 || vAlpha < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * here;
  }`;

const fragmentShader = /* glsl */ `
  varying float vAlpha;
  varying float vSide;
  uniform float daylight;
  void main() {
    gl_FragColor = vec4(vec3(0.78, 0.83, 0.88) * daylight, vAlpha * (1.0 - vSide * vSide * 0.6));
  }`;

/** Chuva caindo, em uma única chamada de desenho; o movimento é todo da placa de vídeo. */
export class Rain {
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  /** À noite os pingos quase só aparecem perto da luz. */
  set night(night: boolean) {
    this.mesh.material.uniforms.daylight.value = night ? 0.45 : 1;
  }
  private readonly fallen = new THREE.Vector3();
  private readonly streak = new THREE.Vector3();
  private readonly clear = new THREE.Vector2();
  private readonly last = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    this.geometry.setIndex([0, 1, 2, 1, 3, 2]);
    const seeds = Float32Array.from({ length: DROPS * 3 }, () => Math.random());
    this.geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 3));
    this.geometry.instanceCount = DROPS;
    this.mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      uniforms: {
        daylight: { value: 1 },
        box: { value: new THREE.Vector3(BOX.x, BOX.y, BOX.z) },
        fallen: { value: this.fallen }, streak: { value: this.streak }, clear: { value: this.clear },
      },
      vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(NOT_IN_MIRRORS);
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  set visible(visible: boolean) {
    this.mesh.visible = visible;
  }

  /** `inside`: câmera dentro do carro. Com `delta` zero, a chuva para no ar. */
  update(delta: number, camera: THREE.Camera, inside: boolean) {
    if (!this.mesh.visible) return;
    this.clear.set(inside ? 2.4 : 0.8, inside ? 3.4 : 2.2);
    if (delta > 0) {
      this.velocity.copy(camera.position).sub(this.last).divideScalar(delta);
      if (this.velocity.length() > JUMP_SPEED) this.velocity.set(0, 0, 0);
      const { fallen } = this;
      // Fica dentro da caixa, para não perder precisão depois de muitas voltas.
      fallen.set((fallen.x + WIND.x * delta) % BOX.x, (fallen.y - FALL_SPEED * delta) % BOX.y, (fallen.z + WIND.z * delta) % BOX.z);
      // O risco é o caminho da gota visto da câmera: em alta velocidade ela vem de frente.
      this.streak.set(WIND.x, -FALL_SPEED, WIND.z).sub(this.velocity).multiplyScalar(STREAK_SECONDS);
    }
    this.last.copy(camera.position);
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}
