import * as THREE from 'three';
import { rotateVector, type VehicleState, type WheelContact } from '../physics/VehicleBody';

/** Poucas nuvens grandes: cada uma cobre muitos pixels e pesa no celular. */
const CAPACITY = 110;
/** Borrifo de água: começa nesta velocidade e fica cheio na outra, em m/s. */
const SPRAY_FROM = 16, SPRAY_FULL = 62;
/** Nuvens por segundo de cada carro, com o borrifo cheio. */
const SPRAY_RATE = 34;
/** Traseira do carro, de onde a água sobe, em metros do centro. */
const SPRAY_BEHIND = 2;
/** Abaixo disto o pneu só marca o chão. */
const SMOKE_FROM = 0.35;

interface Puff {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number; life: number;
  size: number; growth: number;
  spin: number; angle: number;
  alpha: number; dust: number;
}

const vertexShader = /* glsl */ `
  attribute vec3 offset;
  attribute vec4 look; // tamanho, giro, opacidade, poeira
  varying vec2 vUv;
  varying float vAlpha;
  varying float vDust;
  void main() {
    vec4 centre = viewMatrix * vec4(offset, 1.0);
    float c = cos(look.y), s = sin(look.y);
    centre.xy += mat2(c, s, -s, c) * position.xy * look.x;
    // Some ao chegar perto da câmera, para não cobrir a tela.
    vAlpha = look.z * smoothstep(0.7, 2.6, -centre.z);
    vDust = look.w;
    vUv = uv;
    gl_Position = vAlpha < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * centre;
  }`;

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform float daylight;
  varying vec2 vUv;
  varying float vAlpha;
  varying float vDust;
  void main() {
    vec4 puff = texture2D(map, vUv);
    vec3 colour = mix(vec3(0.72, 0.74, 0.77), vec3(0.42, 0.32, 0.2), vDust) * (0.72 + 0.28 * puff.r) * daylight;
    gl_FragColor = vec4(colour, puff.a * vAlpha);
    #include <colorspace_fragment>
  }`;

/** Nuvem irregular: vários borrões somados, mais clara em cima. */
function puffTexture() {
  const size = 64, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const image = c.createImageData(size, size);
  const blobs = Array.from({ length: 9 }, (_, i) => {
    const angle = i * 2.4, reach = i ? 0.2 + 0.12 * ((i * 7) % 3) : 0;
    return { x: 0.5 + Math.cos(angle) * reach * 0.6, y: 0.5 + Math.sin(angle) * reach * 0.6, r: 0.2 + 0.05 * ((i * 5) % 3) };
  });
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size;
    let density = 0;
    for (const blob of blobs) density += Math.max(0, 1 - ((u - blob.x) ** 2 + (v - blob.y) ** 2) / blob.r ** 2) ** 2;
    const rim = Math.max(0, 1 - Math.hypot(u - 0.5, v - 0.5) * 2);
    const alpha = Math.min(1, density * 0.55) * Math.min(1, rim * 2.5);
    const light = 255 * Math.min(1, 0.35 + density * 0.3 + (0.5 - v) * 0.5);
    image.data.set([light, light, light, alpha * 255], (y * size + x) * 4);
  }
  c.putImageData(image, 0, 0);
  return new THREE.CanvasTexture(canvas);
}

/** Fumaça de pneu no asfalto, poeira fora dele e água na chuva, em uma única chamada de desenho. */
export class TyreSmoke {
  /** Na chuva o pneu não queima nem levanta poeira: o que sobe é água, em `spray`. */
  wet = false;
  private readonly sprayOwed = new Map<unknown, number>();
  private readonly puffs: Puff[] = [];
  private readonly last = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, known: false, owed: 0 }));
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly offsets = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly looks = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  /** À noite a fumaça só tem a luz que sobra. */
  set night(night: boolean) {
    this.mesh.material.uniforms.daylight.value = night ? 0.3 : 1;
  }

  constructor(private readonly scene: THREE.Scene) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.setIndex(quad.index);
    this.geometry.setAttribute('position', quad.attributes.position);
    this.geometry.setAttribute('uv', quad.attributes.uv);
    this.geometry.setAttribute('offset', this.offsets);
    this.geometry.setAttribute('look', this.looks);
    this.geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      uniforms: { map: { value: puffTexture() }, daylight: { value: 1 } }, vertexShader, fragmentShader, transparent: true, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  update(delta: number, wheels: readonly WheelContact[]) {
    if (delta <= 0) return;
    if (!this.wet) wheels.forEach((wheel, index) => this.emit(delta, wheel, index));
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const puff = this.puffs[i];
      puff.age += delta;
      if (puff.age >= puff.life) { this.puffs.splice(i, 1); continue; }
      const drag = Math.exp(-1.8 * delta);
      puff.vx *= drag; puff.vz *= drag;
      puff.x += puff.vx * delta; puff.y += puff.vy * delta; puff.z += puff.vz * delta;
      puff.angle += puff.spin * delta;
    }
    this.upload();
  }

  /** Água que um carro joga para trás na pista molhada. `car` só identifica quem é. */
  spray(delta: number, car: unknown, { position, rotation, speedKmh }: VehicleState) {
    const speed = Math.abs(speedKmh) / 3.6;
    const strength = Math.min(1, Math.max(0, speed - SPRAY_FROM) / (SPRAY_FULL - SPRAY_FROM));
    if (strength <= 0 || delta <= 0) return;
    const forward = rotateVector(rotation, { x: 0, y: 0, z: -1 }), right = rotateVector(rotation, { x: 1, y: 0, z: 0 });
    let owed = (this.sprayOwed.get(car) ?? 0) + delta * SPRAY_RATE * (0.35 + 0.65 * strength);
    for (; owed >= 1; owed--) {
      if (this.puffs.length >= CAPACITY) this.puffs.shift();
      const behind = SPRAY_BEHIND + Math.random() * speed * delta, side = (Math.random() < 0.5 ? -0.8 : 0.8) + (Math.random() - 0.5) * 0.4;
      // Sai do pneu mais devagar que o carro e fica para trás.
      const carry = speed * 0.78;
      this.puffs.push({
        x: position.x - forward.x * behind + right.x * side,
        y: position.y - 0.45 - forward.y * behind + right.y * side,
        z: position.z - forward.z * behind + right.z * side,
        vx: forward.x * carry + right.x * side + (Math.random() - 0.5) * 2,
        vy: 0.8 + Math.random() * 1.3 * strength,
        vz: forward.z * carry + right.z * side + (Math.random() - 0.5) * 2,
        age: 0, life: 0.6 + Math.random() * 0.5,
        size: 0.6, growth: 2.2 + Math.random() * 1.4,
        spin: (Math.random() - 0.5) * 1.2, angle: Math.random() * Math.PI * 2,
        alpha: 0.16 + 0.3 * strength, dust: 0,
      });
    }
    this.sprayOwed.set(car, owed);
  }

  private emit(delta: number, wheel: WheelContact, index: number) {
    const last = this.last[index];
    const dx = wheel.x - last.x, dy = wheel.y - last.y, dz = wheel.z - last.z;
    const speed = Math.hypot(dx, dz) / delta, moved = last.known && speed < 120;
    Object.assign(last, { x: wheel.x, y: wheel.y, z: wheel.z, known: wheel.grounded });
    if (!moved || !wheel.grounded) { last.owed = 0; return; }
    const dust = wheel.surface === 'grass';
    const strength = dust
      ? Math.min(1, Math.max(0, speed - 12) / 45)
      : wheel.surface === 'road' ? Math.max(0, wheel.slide - SMOKE_FROM) / (1 - SMOKE_FROM) : 0;
    if (strength <= 0) { last.owed = 0; return; }
    last.owed += delta * (dust ? 3 + 11 * strength : 6 + 16 * strength);
    while (last.owed >= 1) {
      last.owed--;
      if (this.puffs.length >= CAPACITY) this.puffs.shift();
      // Espalha pelo trecho percorrido no quadro, para não formar bolas alinhadas.
      const back = Math.random(), carry = dust ? 0.5 : 0.42;
      this.puffs.push({
        x: wheel.x - dx * back, y: wheel.y - dy * back + 0.16, z: wheel.z - dz * back,
        vx: (dx / delta) * carry + (Math.random() - 0.5) * 1.4,
        vy: 0.55 + Math.random() * 0.6,
        vz: (dz / delta) * carry + (Math.random() - 0.5) * 1.4,
        age: 0, life: 0.9 + Math.random() * 0.6,
        size: 0.5, growth: 1.5 + Math.random() * 0.9,
        spin: (Math.random() - 0.5) * 1.6, angle: Math.random() * Math.PI * 2,
        alpha: (dust ? 0.34 : 0.3) + 0.3 * strength, dust: dust ? 1 : 0,
      });
    }
  }

  private upload() {
    const { puffs } = this;
    this.mesh.visible = puffs.length > 0;
    this.geometry.instanceCount = puffs.length;
    if (!puffs.length) return;
    puffs.forEach((puff, i) => {
      const t = puff.age / puff.life;
      this.offsets.setXYZ(i, puff.x, puff.y, puff.z);
      this.looks.setXYZW(i, puff.size + puff.growth * Math.sqrt(t), puff.angle, puff.alpha * Math.min(1, t * 8) * (1 - t) ** 1.4, puff.dust);
    });
    this.offsets.needsUpdate = this.looks.needsUpdate = true;
  }

  clear() {
    this.puffs.length = 0;
    for (const last of this.last) last.known = false;
    this.upload();
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.geometry.dispose();
    this.mesh.material.uniforms.map.value.dispose();
    this.mesh.material.dispose();
  }
}
