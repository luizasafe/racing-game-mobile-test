import * as THREE from 'three';
import type { WheelContact } from '../physics/VehicleBody';

/** Trechos guardados; ao encher, os mais antigos dão lugar aos novos. */
const CAPACITY = 1600;
const HALF_WIDTH = 0.135;
const MIN_LENGTH = 0.3;
/** Salto maior que isto em um quadro é reposicionamento do carro. */
const MAX_LENGTH = 8;
/** Acima das faixas e do emborrachado da pista, e das zebras desenhadas. */
const LIFT = { road: 0.018, kerb: 0.04, grass: 0.03 };

interface Trail {
  active: boolean;
  x: number; y: number; z: number;
  /** Borda esquerda e direita do último ponto. */
  edge: number[];
  hasEdge: boolean;
  alpha: number;
}

/** Marca com bordas gastas, para não parecer uma fita recortada. */
function markTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 32; canvas.height = 4;
  const c = canvas.getContext('2d')!;
  const image = c.createImageData(32, 4);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 32; x++) {
    const edge = Math.min(1, Math.min(x, 31 - x) / 5);
    const groove = 0.82 + 0.18 * Math.cos((x / 31) * Math.PI * 6);
    image.data.set([255, 255, 255, 255 * edge * groove], (y * 32 + x) * 4);
  }
  c.putImageData(image, 0, 0);
  return new THREE.CanvasTexture(canvas);
}

/** Borracha deixada no asfalto e sulcos na grama, em uma única malha reciclada. */
export class TyreMarks {
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly positions = new THREE.BufferAttribute(new Float32Array(CAPACITY * 12), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly colors = new THREE.BufferAttribute(new Uint8Array(CAPACITY * 16), 4, true).setUsage(THREE.DynamicDrawUsage);
  private readonly trails: Trail[] = Array.from({ length: 4 }, () =>
    ({ active: false, x: 0, y: 0, z: 0, edge: [0, 0, 0, 0, 0, 0], hasEdge: false, alpha: 0 }));
  /** Asfalto molhado não guarda risco de borracha; a grama continua marcando. */
  wet = false;
  private next = 0;
  private used = 0;

  constructor(private readonly scene: THREE.Scene) {
    const uvs = new Float32Array(CAPACITY * 8), indices = new Uint16Array(CAPACITY * 6);
    for (let i = 0; i < CAPACITY; i++) {
      const v = i * 4;
      uvs.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
      indices.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('color', this.colors);
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      map: markTexture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    this.mesh.frustumCulled = false;
    // Depois do emborrachado do asfalto e antes da linha de frenagem.
    this.mesh.renderOrder = 0.5;
    scene.add(this.mesh);
  }

  update(wheels: readonly WheelContact[]) {
    wheels.forEach((wheel, index) => {
      const trail = this.trails[index];
      const onGrass = wheel.surface === 'grass';
      const alpha = !wheel.grounded ? 0 : onGrass ? 0.5 : this.wet ? 0 : Math.min(0.9, wheel.slide * 1.6);
      if (alpha < 0.05) { trail.active = false; return; }
      if (!trail.active) { this.begin(trail, wheel); return; }
      const y = wheel.y + LIFT[wheel.surface];
      const dx = wheel.x - trail.x, dz = wheel.z - trail.z, length = Math.hypot(dx, dz);
      if (length < MIN_LENGTH) return;
      if (length > MAX_LENGTH) { this.begin(trail, wheel); return; }
      const sideX = (dz / length) * HALF_WIDTH, sideZ = (-dx / length) * HALF_WIDTH;
      if (!trail.hasEdge) {
        trail.edge = [trail.x + sideX, trail.y, trail.z + sideZ, trail.x - sideX, trail.y, trail.z - sideZ];
        trail.hasEdge = true;
      }
      const edge = [wheel.x + sideX, y, wheel.z + sideZ, wheel.x - sideX, y, wheel.z - sideZ];
      this.push(trail.edge, edge, trail.alpha, alpha, onGrass);
      Object.assign(trail, { x: wheel.x, y, z: wheel.z, edge, alpha });
    });
  }

  private begin(trail: Trail, wheel: WheelContact) {
    // Começa transparente, para a marca surgir aos poucos.
    Object.assign(trail, { active: true, hasEdge: false, x: wheel.x, y: wheel.y + LIFT[wheel.surface], z: wheel.z, alpha: 0 });
  }

  private push(from: number[], to: number[], alphaFrom: number, alphaTo: number, onGrass: boolean) {
    const slot = this.next;
    this.next = (slot + 1) % CAPACITY;
    this.used = Math.max(this.used, slot + 1);
    this.positions.array.set(from, slot * 12);
    this.positions.array.set(to, slot * 12 + 6);
    const [r, g, b] = onGrass ? [38, 26, 13] : [3, 3, 4];
    const a = alphaFrom * 255, z = alphaTo * 255;
    this.colors.array.set([r, g, b, a, r, g, b, a, r, g, b, z, r, g, b, z], slot * 16);
    this.positions.addUpdateRange(slot * 12, 12);
    this.colors.addUpdateRange(slot * 16, 16);
    this.positions.needsUpdate = this.colors.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, this.used * 6);
  }

  /** Interrompe os riscos em andamento; os que já estão na pista ficam. */
  lift() {
    for (const trail of this.trails) trail.active = false;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}
