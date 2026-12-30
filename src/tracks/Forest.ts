import * as THREE from 'three';
import { createRandom } from './sceneTools';
import type { Ground } from './Surroundings';
import { offsetPoint, type Track } from './Track';
import { TRACK } from './trackConfigs';
import { trackWoods } from './woods';

// A mata que fecha o horizonte de uma pista dentro de um parque: duas cortinas de
// árvores pintadas, atrás das árvores de verdade. Custa poucos triângulos.

/** Distância do muro e altura de cada cortina, em metros. */
const CURTAINS = [{ away: 62, height: 15 }, { away: 105, height: 21 }];
/** Altura da cortina na beira de um bosque conhecido. */
const WOOD_HEIGHT = 16;
/** Um ponto a cada tantos metros, e a largura de uma repetição da pintura. */
const STEP = 12, REPEAT = 120;

function forestTexture() {
  const width = 2048, height = 256, canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const c = canvas.getContext('2d')!, random = createRandom(4122);
  c.fillStyle = 'rgba(38,54,26,0.01)'; c.fillRect(0, 0, width, height);
  // De trás para a frente: as copas de trás são mais altas e mais claras.
  if (TRACK.scenery.conifers) paintSpruces(c, width, height, random);
  else for (let layer = 0; layer < 3; layer++) for (let x = 0; x < width; x += 26 + random() * 22) {
    const top = 26 + layer * 34 + random() * 46, radius = 26 + random() * 20;
    const hue = 78 + random() * 26, light = 24 - layer * 4 + random() * 5;
    for (let i = 0; i < 90; i++) {
      const angle = random() * 6.28, reach = Math.sqrt(random()) * radius;
      const dx = Math.cos(angle) * reach, dy = Math.sin(angle) * reach * 1.15;
      c.fillStyle = `hsl(${hue},${26 + random() * 10}%,${light - dy * 0.13 + random() * 5}%)`;
      // Desenha também do outro lado da borda, para a emenda não aparecer.
      for (const shift of [-width, 0, width]) {
        c.beginPath(); c.ellipse(x + dx + shift, top + radius + dy, 7 + random() * 5, 5 + random() * 4, 0, 0, 7); c.fill();
      }
    }
    c.fillStyle = `hsl(${hue},24%,${light - 7}%)`;
    for (const shift of [-width, 0, width]) c.fillRect(x - radius * 0.8 + shift, top + radius * 1.5, radius * 1.6, height);
  }
  const shade = c.createLinearGradient(0, height * 0.55, 0, height);
  shade.addColorStop(0, 'rgba(12,18,8,0)'); shade.addColorStop(1, 'rgba(12,18,8,.75)');
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = shade; c.fillRect(0, 0, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Abetos lado a lado: pontas de alturas diferentes e ramos caídos dos dois lados do tronco. */
function paintSpruces(c: CanvasRenderingContext2D, width: number, height: number, random: () => number) {
  for (let layer = 0; layer < 3; layer++) for (let x = 0; x < width; x += 17 + random() * 17) {
    const top = 8 + layer * 26 + random() * 52, half = 20 + random() * 12, hue = 96 + random() * 34, light = 21 - layer * 3.5 + random() * 4;
    for (const shift of [-width, 0, width]) {
      c.fillStyle = `hsl(${hue},24%,${light * 0.55}%)`;
      c.beginPath(); c.moveTo(x + shift, top); c.lineTo(x + shift - half, height); c.lineTo(x + shift + half, height); c.fill();
    }
    for (let y = top; y < height; y += 5) {
      const reach = half * Math.min(1, (y - top + 5) / (height * 0.62)) + 2;
      for (const side of [-1, 1]) {
        const tip = reach * (0.75 + random() * 0.45), drop = 4 + random() * 7;
        c.strokeStyle = `hsl(${hue},${22 + random() * 10}%,${light + random() * 7 - 2}%)`; c.lineWidth = 3 + random() * 2.5;
        for (const shift of [-width, 0, width]) {
          c.beginPath(); c.moveTo(x + shift, y); c.quadraticCurveTo(x + shift + side * tip * 0.6, y + drop * 0.3, x + shift + side * tip, y + drop); c.stroke();
        }
      }
    }
  }
}

export function addForest(scene: THREE.Scene, track: Track, ground: Ground) {
  const { nodes, spacing } = track, step = Math.round(STEP / spacing);
  const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  const woods = trackWoods(track.id);
  // Bosques conhecidos: uma cortina na beira de cada um, vista por dentro e por fora.
  for (const ring of woods?.rings ?? []) {
    let along = 0, last: { x: number; z: number } | null = null;
    ring.forEach((from, k) => {
      const to = ring[(k + 1) % ring.length], length = Math.hypot(to.x - from.x, to.z - from.z), parts = Math.max(1, Math.round(length / (STEP * 1.5)));
      for (let i = 0; i <= parts; i++) {
        const point = { x: from.x + ((to.x - from.x) * i) / parts, z: from.z + ((to.z - from.z) * i) / parts };
        if (ground.gap(point.x, point.z) < 14) { last = null; continue; }
        if (last) along += Math.hypot(point.x - last.x, point.z - last.z);
        const y = ground.height(point.x, point.z) - 0.5, n = position.length / 3;
        position.push(point.x, y, point.z, point.x, y + WOOD_HEIGHT, point.z);
        normal.push(0, 1, 0, 0, 1, 0);
        uv.push(along / REPEAT, 0, along / REPEAT, 1);
        if (last) index.push(n - 2, n, n - 1, n - 1, n, n + 1);
        last = point;
      }
    });
  }
  if (!woods) for (const { away, height } of CURTAINS) for (const side of [1, -1]) {
    let along = side * away, last: { x: number; z: number } | null = null;
    for (let i = 0; i <= nodes.length; i += step) {
      const node = nodes[i % nodes.length];
      const point = offsetPoint(node, side * ((side === 1 ? node.wallLeft : node.wallRight) + away));
      // Onde outro trecho da pista passa perto, a cortina abre.
      if (ground.gap(point.x, point.z) < away - 10) { last = null; continue; }
      if (last) along += Math.hypot(point.x - last.x, point.z - last.z);
      const y = ground.height(point.x, point.z) - 0.5, n = position.length / 3;
      position.push(point.x, y, point.z, point.x, y + height, point.z);
      // A luz vem de cima, igual para a cortina toda.
      normal.push(0, 1, 0, 0, 1, 0);
      uv.push(along / REPEAT, 0, along / REPEAT, 1);
      if (last) index.push(n - 2, n, n - 1, n - 1, n, n + 1);
      last = point;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const material = new THREE.MeshLambertMaterial({ map: forestTexture(), alphaTest: 0.5, side: THREE.DoubleSide });
  // Os dois lados com a mesma luz.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  scene.add(new THREE.Mesh(geometry, material));
}
