import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Block, Ground } from './Surroundings';
import { createRandom } from './sceneTools';
import type { Track } from './Track';
import { TRACK } from './trackConfigs';
import { trackWoods } from './woods';

// Árvores com folhagem recortada. Cada tipo é uma malha só, repetida em grupos
// por região, para o aparelho desenhar apenas as que estão à vista.

const REGION = 170;
const LEAF_SIZE = 256;

/** Metade esquerda: ramo de folhas recortado. Direita: casca do tronco. */
function foliageTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = LEAF_SIZE * 2; canvas.height = LEAF_SIZE;
  const c = canvas.getContext('2d')!, random = createRandom(301);
  // Fundo verde e transparente: sem isso as bordas das folhas ficam escuras.
  c.fillStyle = 'rgba(70,92,40,0.01)'; c.fillRect(0, 0, LEAF_SIZE, LEAF_SIZE);
  const middle = LEAF_SIZE / 2;
  for (let i = 0; i < 1150; i++) {
    const depth = i / 1150, angle = random() * 6.28, reach = Math.pow(random(), 0.62) * middle * 0.86;
    const x = middle + Math.cos(angle) * reach, y = middle + Math.sin(angle) * reach;
    const light = 17 + depth * 20 + random() * 10 - (y / LEAF_SIZE) * 6;
    c.save();
    c.translate(x, y); c.rotate(random() * 6.28);
    c.fillStyle = `hsl(${78 + random() * 26},${27 + random() * 14}%,${light + 5}%)`;
    c.beginPath(); c.ellipse(0, 0, 6 + random() * 4.5, 2.2 + random() * 1.8, 0, 0, 7); c.fill();
    c.strokeStyle = `hsla(80,30%,${light + 9}%,.6)`; c.lineWidth = 0.8;
    c.beginPath(); c.moveTo(-6, 0); c.lineTo(6, 0); c.stroke();
    c.restore();
  }
  c.fillStyle = '#5d4c3a'; c.fillRect(LEAF_SIZE, 0, LEAF_SIZE, LEAF_SIZE);
  for (let i = 0; i < 260; i++) {
    c.fillStyle = `hsla(${24 + random() * 14},22%,${16 + random() * 30}%,.5)`;
    c.fillRect(LEAF_SIZE + random() * LEAF_SIZE, random() * LEAF_SIZE, 2 + random() * 5, 20 + random() * 60);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

interface Puff { x: number; y: number; z: number; radius: number }

/** Tronco e copa: um miolo escuro e, em volta, ramos com a luz de uma copa redonda. */
function treeGeometry(seed: number, trunkHeight: number, trunkRadius: number, puffs: Puff[], cardsPerPuff: number) {
  const random = createRandom(seed), parts: THREE.BufferGeometry[] = [];
  const paint = (geometry: THREE.BufferGeometry, shade: (y: number) => number) => {
    const { position } = geometry.attributes, colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) colors.fill(shade(position.getY(i)), i * 3, i * 3 + 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(geometry.index ? geometry.toNonIndexed() : geometry);
  };
  const bottom = Math.min(...puffs.map((p) => p.y - p.radius)), top = Math.max(...puffs.map((p) => p.y + p.radius));
  const light = (y: number) => 0.62 + 0.6 * Math.max(0, Math.min(1, (y - bottom) / (top - bottom)));

  const trunk = new THREE.CylinderGeometry(trunkRadius * 0.55, trunkRadius, trunkHeight, 6, 1, true).translate(0, trunkHeight / 2, 0);
  const trunkUv = trunk.attributes.uv;
  for (let i = 0; i < trunkUv.count; i++) trunkUv.setX(i, 0.55 + trunkUv.getX(i) * 0.4);
  paint(trunk, () => 1);

  for (const puff of puffs) {
    // O miolo impede de ver através da copa, inclusive de longe.
    const core = new THREE.IcosahedronGeometry(puff.radius * 0.5, 0);
    core.attributes.uv.array.fill(0.25);
    core.attributes.uv.needsUpdate = true;
    paint(core.scale(1, 0.85, 1).translate(puff.x, puff.y, puff.z), (y) => light(y) * 0.5);
    for (let i = 0; i < cardsPerPuff; i++) {
      // Espiral de Fibonacci: ramos bem distribuídos em volta do miolo.
      const v = 1 - (2 * (i + 0.5)) / cardsPerPuff, around = i * 2.39996 + random() * 0.5, flat = Math.sqrt(1 - v * v);
      const out = new THREE.Vector3(Math.cos(around) * flat, v, Math.sin(around) * flat);
      const size = puff.radius * (1.2 + random() * 0.4);
      const card = new THREE.PlaneGeometry(size, size);
      const uv = card.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.02 + uv.getX(k) * 0.46, 0.03 + uv.getY(k) * 0.94);
      const spin = new THREE.Matrix4().makeRotationZ(random() * 6.28);
      const tilt = out.clone().add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.1)).normalize();
      const face = new THREE.Matrix4().lookAt(tilt, new THREE.Vector3(), new THREE.Vector3(0.1, 1, 0.1).normalize());
      card.applyMatrix4(spin).applyMatrix4(face)
        .translate(puff.x + out.x * puff.radius * 0.66, puff.y + out.y * puff.radius * 0.58, puff.z + out.z * puff.radius * 0.66);
      const { position, normal } = card.attributes, n = new THREE.Vector3();
      for (let k = 0; k < 4; k++) {
        n.set(position.getX(k) - puff.x, position.getY(k) - puff.y + puff.radius * 0.35, position.getZ(k) - puff.z).normalize();
        normal.setXYZ(k, n.x, n.y, n.z);
      }
      paint(card, light);
    }
  }
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

/** Abeto das Ardenas: saias de ramos caídos em volta de um miolo escuro, em ponta. */
function spruceGeometry(seed: number, height: number, width: number) {
  const random = createRandom(seed), parts: THREE.BufferGeometry[] = [], tiers = 7, skirt = 1.2;
  // Verde mais escuro e frio que o das outras árvores.
  const paint = (geometry: THREE.BufferGeometry, shade: (y: number) => number, tint = [0.5, 0.68, 0.56]) => {
    const { position } = geometry.attributes, colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) tint.forEach((part, k) => { colors[i * 3 + k] = part * shade(position.getY(i)); });
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(geometry.index ? geometry.toNonIndexed() : geometry);
  };
  const trunk = new THREE.CylinderGeometry(0.16, 0.26, skirt + 1.5, 5, 1, true).translate(0, (skirt + 1.5) / 2, 0);
  const trunkUv = trunk.attributes.uv;
  for (let i = 0; i < trunkUv.count; i++) trunkUv.setX(i, 0.55 + trunkUv.getX(i) * 0.4);
  paint(trunk, () => 0.8, [1, 1, 1]);
  const core = new THREE.ConeGeometry(width * 0.62, height - skirt, 7, 1, true).translate(0, skirt + (height - skirt) / 2, 0);
  core.attributes.uv.array.fill(0.25);
  paint(core, (y) => 0.4 + 0.3 * (y / height));
  for (let tier = 0; tier < tiers; tier++) {
    const t = tier / tiers, y = skirt + (height - skirt) * (t * 0.94 + 0.09), reach = width * (1.02 - t) + 0.25, branches = tier < 4 ? 7 : 5;
    for (let i = 0; i < branches; i++) {
      const card = new THREE.PlaneGeometry(reach * 1.25, reach * 1.35).rotateX(-Math.PI / 2).translate(0, 0, reach * 0.62);
      const { uv, normal } = card.attributes;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.02 + uv.getX(k) * 0.46, 0.03 + uv.getY(k) * 0.94);
      const around = (i / branches) * 6.283 + tier * 0.9 + random() * 0.35;
      card.rotateX(0.62 + random() * 0.22).rotateY(around).translate(0, y, 0);
      const out = new THREE.Vector3(Math.sin(around), 0.75, Math.cos(around)).normalize();
      for (let k = 0; k < normal.count; k++) normal.setXYZ(k, out.x, out.y, out.z);
      paint(card, () => 0.72 + 0.4 * t + random() * 0.1);
    }
  }
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return merged;
}

function species() {
  // Nas Ardenas, duas de cada três árvores são abetos.
  if (TRACK.scenery.conifers) return [
    spruceGeometry(4, 13, 2.7), spruceGeometry(5, 16.5, 3),
    treeGeometry(2, 3, 0.28, [{ x: 0.2, y: 4.8, z: 0, radius: 2.3 }, { x: -0.7, y: 6.4, z: 0.4, radius: 1.7 }], 17),
  ];
  return [
    // Copa larga e baixa.
    treeGeometry(1, 3.4, 0.34, [
      { x: 0, y: 5.4, z: 0, radius: 2.5 }, { x: 1.9, y: 4.5, z: 0.6, radius: 1.8 }, { x: -1.5, y: 4.7, z: 1.2, radius: 1.9 },
      { x: -0.4, y: 4.4, z: -1.9, radius: 1.8 },
    ], 13),
    // Copa redonda.
    treeGeometry(2, 3, 0.28, [{ x: 0.2, y: 4.8, z: 0, radius: 2.3 }, { x: -0.7, y: 6.4, z: 0.4, radius: 1.7 }], 17),
    // Eucalipto: alto, com a copa em andares.
    treeGeometry(3, 9.5, 0.3, [
      { x: 0.3, y: 7.4, z: 0.2, radius: 1.7 }, { x: -0.7, y: 9.6, z: -0.3, radius: 1.9 }, { x: 0.4, y: 11.8, z: 0.3, radius: 1.6 },
    ], 12),
  ];
}

function foliageMaterial() {
  const material = new THREE.MeshLambertMaterial({
    map: foliageTexture(), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide,
  });
  // Os dois lados do ramo usam a luz da copa, e não a da folha plana.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  return material;
}

export function addTrees(scene: THREE.Scene, ground: Ground, track: Track, city: Block[]) {
  const random = createRandom(1940), { nodes } = track;
  const { trees: { count: wanted, spread }, clearings } = TRACK.scenery;
  interface Spot { x: number; z: number; kind: number; scale: number }
  const regions = new Map<string, Spot[]>();
  let planted = 0;
  const cleared = clearings.map(([from, to, radius]) => {
    const first = Math.round(from / track.spacing), last = Math.round(to / track.spacing);
    return { radius, nodes: Array.from({ length: last - first }, (_, i) => nodes[(first + i + nodes.length) % nodes.length]) };
  });
  // Com os bosques de verdade conhecidos, quase nenhuma árvore fica fora deles.
  const woods = trackWoods(track.id);
  const plant = (x: number, z: number, kind: number) => {
    if (woods && !woods.inside(x, z) && random() > 0.02) return;
    const gap = ground.gap(x, z);
    if (gap < 13 || gap > 210) return;
    // A área dos boxes e das arquibancadas fica livre.
    if (cleared.some((area) => area.nodes.some((other) => Math.hypot(other.x - x, other.z - z) < area.radius))) return;
    if (city.some((block) => Math.hypot(block.x - x, block.z - z) < Math.max(block.width, block.depth) / 2 + 4)) return;
    const key = `${kind}:${Math.floor(x / REGION)}:${Math.floor(z / REGION)}`;
    const list = regions.get(key) ?? [];
    regions.set(key, list);
    list.push({ x, z, kind, scale: 0.75 + random() * 0.65 });
    planted++;
  };
  for (let attempt = 0; attempt < (woods ? 9000 : 1500) && planted < wanted; attempt++) {
    const node = nodes[Math.floor(random() * nodes.length)];
    const x = node.x + (random() * 2 - 1) * spread, z = node.z + (random() * 2 - 1) * spread;
    // Bosques de um mesmo tipo, com algumas árvores soltas.
    const kind = Math.floor(random() * 3), group = random() < 0.4 ? 1 : 3 + Math.floor(random() * 9);
    for (let i = 0; i < group; i++) {
      const reach = Math.sqrt(random()) * group * 2.4, angle = random() * 6.28;
      plant(x + Math.cos(angle) * reach, z + Math.sin(angle) * reach, random() < 0.75 ? kind : Math.floor(random() * 3));
    }
  }

  const geometries = species(), material = foliageMaterial();
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  for (const spots of regions.values()) {
    const mesh = new THREE.InstancedMesh(geometries[spots[0].kind], material, spots.length);
    spots.forEach(({ x, z, scale }, i) => {
      dummy.position.set(x, ground.height(x, z) - 0.25, z);
      dummy.rotation.set(0, random() * 6.28, 0);
      dummy.scale.set(scale, scale * (0.9 + random() * 0.25), scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.setHSL(0.16 + random() * 0.1, 0.22, 0.72 + random() * 0.24));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}
