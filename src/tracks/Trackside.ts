import * as THREE from 'three';
import { NOT_IN_MIRRORS } from '../graphics/layers';
import { createRandom } from './sceneTools';
import { ribbon, type Offset } from './ribbon';
import { groundY, offsetPoint, WALL_THICKNESS, type Track, type TrackNode } from './Track';
import { TRACK } from './trackConfigs';

// O que fica na beira da pista: muros com faixas pintadas, alambrado, pneus nas
// saídas de curva e tufos de grama. As marcas nas placas são fictícias.

const WALL_HEIGHT = 0.95;
/** Comprimento de uma repetição da pintura do muro, em metros. */
const WALL_REPEAT = 64;
const FENCE_TOP = 3.7;
const POST_EVERY = 5;
const TYRES_HEIGHT = 1.02;
const TYRES_DEPTH = 0.3;

const BANNERS: Array<{ text: string; back: string; ink: string }> = [
  { text: 'RACING LAB', back: '#e4520f', ink: '#f3f1ea' },
  { text: 'APEX', back: '#14171c', ink: '#ffb320' },
  { text: 'INTERLAB', back: '#f1efe8', ink: '#1f4f8c' },
  { text: 'LINHA IDEAL', back: '#1f6b43', ink: '#f3f1ea' },
];

function finish(canvas: HTMLCanvasElement, anisotropy: number) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/** Muro de concreto em blocos, com faixas pintadas a cada tanto. */
function wallTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 4096; canvas.height = 64;
  const c = canvas.getContext('2d')!, random = createRandom(19), meter = canvas.width / WALL_REPEAT;
  c.fillStyle = '#c3c1ba'; c.fillRect(0, 0, 4096, 64);
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = `rgba(${random() < 0.5 ? '70,66,60' : '240,238,230'},${random() * 0.09})`;
    c.fillRect(random() * 4096, random() * 64, 2 + random() * 26, 1 + random() * 9);
  }
  BANNERS.forEach(({ text, back, ink }, i) => {
    const from = (i * 16 + 2) * meter, width = 12 * meter;
    c.fillStyle = back; c.fillRect(from, 5, width, 50);
    c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'italic 900 42px -apple-system, "Helvetica Neue", Arial, sans-serif';
    c.fillText(text, from + width / 2, 31, width * 0.9);
  });
  for (let x = 0; x < 4096; x += meter * 4) { c.fillStyle = 'rgba(40,38,35,.55)'; c.fillRect(x, 0, 2, 64); }
  // Marcas de borracha e terra respingada junto ao chão.
  const dirt = c.createLinearGradient(0, 30, 0, 64);
  dirt.addColorStop(0, 'rgba(66,56,42,0)'); dirt.addColorStop(1, 'rgba(66,56,42,.55)');
  c.fillStyle = dirt; c.fillRect(0, 30, 4096, 34);
  for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(20,20,22,${0.08 + random() * 0.2})`; c.fillRect(random() * 4096, 22 + random() * 30, 30 + random() * 130, 1 + random() * 2.5); }
  return finish(canvas, 8);
}

/** Tela de arame com cabos de aço. */
function fenceTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.strokeStyle = 'rgba(176,184,190,.75)'; c.lineWidth = 1.5;
  for (let i = -128; i <= 256; i += 16) {
    c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 128, 128); c.moveTo(i + 128, 0); c.lineTo(i, 128); c.stroke();
  }
  c.fillStyle = 'rgba(205,210,214,.95)'; c.fillRect(0, 60, 128, 4);
  return finish(canvas, 4);
}

/** Pilha de pneus vista de lado. Uma repetição vale 2 metros. */
function tyresTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const c = canvas.getContext('2d')!, random = createRandom(5);
  c.fillStyle = '#0d0e10'; c.fillRect(0, 0, 256, 128);
  for (let row = 0; row < 4; row++) for (let column = 0; column < 4; column++) {
    const x = column * 64 + 2, y = row * 32 + 2, painted = column < 1;
    const shade = c.createLinearGradient(0, y, 0, y + 29), light = painted ? 200 : 46 + random() * 16;
    shade.addColorStop(0, `rgb(${light},${light},${light})`); shade.addColorStop(0.35, `rgb(${light * 0.72},${light * 0.72},${light * 0.74})`);
    shade.addColorStop(1, `rgb(${light * 0.28},${light * 0.28},${light * 0.3})`);
    c.fillStyle = shade; c.beginPath(); c.roundRect(x, y, 60, 28, 10); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 2;
    for (const line of [10, 18]) { c.beginPath(); c.moveTo(x + 5, y + line); c.lineTo(x + 55, y + line); c.stroke(); }
  }
  return finish(canvas, 4);
}

export function addBarriers(scene: THREE.Scene, track: Track, brakingZones: number[]) {
  const { nodes, spacing } = track, count = nodes.length;
  const { fences } = TRACK.scenery;
  const double = { side: THREE.DoubleSide };
  const near = (index: number, from: number, to: number) => {
    // Distância com sinal até a largada, em metros.
    const meters = (index * spacing > (from + to) / 2 + (count * spacing) / 2 ? index - count : index) * spacing;
    return meters >= from && meters <= to;
  };
  // Lado de fora das freadas fortes: ali entram pneus e alambrado.
  const escape = new Set<string>();
  for (const zone of brakingZones) {
    const side = nodes[zone].curvature > 0 ? -1 : 1;
    for (let k = -Math.round(20 / spacing); k <= Math.round(65 / spacing); k++) escape.add(`${side}:${(zone + k + count) % count}`);
  }

  const wallMaterial = new THREE.MeshLambertMaterial({ map: wallTexture(), ...double });
  const capMaterial = new THREE.MeshLambertMaterial({ color: 0xcfccc4, ...double });
  const fenceMaterial = new THREE.MeshLambertMaterial({ map: fenceTexture(), transparent: true, depthWrite: false, ...double });
  const tyresMaterial = new THREE.MeshLambertMaterial({ map: tyresTexture(), ...double });
  const tyresTop = new THREE.MeshLambertMaterial({ color: 0x1b1c1f, ...double });
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, castShadow = false) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = castShadow; mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };

  const posts: Array<{ node: TrackNode; lateral: number }> = [];
  for (const side of [1, -1]) {
    const wall = (extra: number): Offset => (node) => side * ((side === 1 ? node.wallLeft : node.wallRight) + extra);
    // Do lado direito a pintura corre ao contrário, para o texto não sair espelhado.
    const along = (repeat: number, rows = 1) => (meters: number, across: 0 | 1): [number, number] => [(side * meters) / repeat, across * rows];
    add(ribbon(track, wall(0), wall(0.001), 0, undefined, undefined, WALL_HEIGHT, along(WALL_REPEAT)), wallMaterial);
    add(ribbon(track, wall(0), wall(WALL_THICKNESS), WALL_HEIGHT), capMaterial);
    // A sombra sai da face de trás: a da frente não risca a si mesma.
    add(ribbon(track, wall(WALL_THICKNESS), wall(WALL_THICKNESS + 0.001), -0.4, undefined, undefined, WALL_HEIGHT), capMaterial, true);

    const fenced = (_: TrackNode, index: number) => escape.has(`${side}:${index}`)
      || fences.some(([at, from, to]) => at === side && near(index, from, to));
    const fence = add(ribbon(track, wall(0.3), wall(0.3), WALL_HEIGHT, fenced, undefined, FENCE_TOP, along(1.3, 2)), fenceMaterial);
    // Antes das marcas de pneu e da fumaça.
    fence.renderOrder = 0.2;
    const step = Math.max(1, Math.round(POST_EVERY / spacing));
    for (let i = 0; i < count; i += step) if (fenced(nodes[i], i)) posts.push({ node: nodes[i], lateral: wall(0.36)(nodes[i]) });

    const stacked = (_: TrackNode, index: number) => escape.has(`${side}:${index}`);
    add(ribbon(track, wall(-TYRES_DEPTH), wall(-TYRES_DEPTH), 0, stacked, undefined, TYRES_HEIGHT, along(2)), tyresMaterial);
    add(ribbon(track, wall(-TYRES_DEPTH), wall(0.02), TYRES_HEIGHT, stacked), tyresTop);
  }

  const post = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.09, FENCE_TOP - WALL_HEIGHT + 0.15, 0.09), new THREE.MeshLambertMaterial({ color: 0x9aa2a8 }), posts.length);
  const dummy = new THREE.Object3D();
  posts.forEach(({ node, lateral }, i) => {
    const point = offsetPoint(node, lateral);
    dummy.position.set(point.x, groundY(node, lateral) + (FENCE_TOP + WALL_HEIGHT) / 2, point.z);
    dummy.rotation.y = Math.atan2(-node.tx, -node.tz);
    dummy.updateMatrix(); post.setMatrixAt(i, dummy.matrix);
  });
  scene.add(post);
}

const TUFT_CHUNK = 50;
const TUFT_REACH = 95;
const TUFTS_PER_METER = 3.4;

function tuftTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 64;
  const c = canvas.getContext('2d')!, random = createRandom(203);
  c.fillStyle = 'rgba(112,124,60,0.01)'; c.fillRect(0, 0, 128, 64);
  c.lineCap = 'round';
  for (let i = 0; i < 80; i++) {
    const x = 10 + random() * 108, height = 18 + random() * 42 * (1 - Math.abs(x - 64) / 90), lean = (random() - 0.5) * 26;
    const dry = random() < 0.2;
    c.strokeStyle = `hsl(${dry ? 54 : 74 + random() * 18},${dry ? 34 : 38}%,${31 + (i / 80) * 14 + random() * 7}%)`;
    c.lineWidth = 1.6 + random() * 1.5;
    c.beginPath(); c.moveTo(x, 64); c.quadraticCurveTo(x + lean * 0.2, 64 - height * 0.6, x + lean, 64 - height); c.stroke();
  }
  const texture = finish(canvas, 1);
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/**
 * Tufos de grama entre o asfalto e o muro. Só os trechos próximos são desenhados.
 * Devolve como mudar o alcance: 1 é o normal, 0 tira a grama.
 */
export function addGrassTufts(scene: THREE.Scene, track: Track) {
  const { nodes, spacing } = track, random = createRandom(8);
  // Dois cartões cruzados, com a luz do chão para não destoar da grama.
  const card = new THREE.PlaneGeometry(0.62, 0.2).translate(0, 0.085, 0);
  const positions: number[] = [], uvs: number[] = [], normals: number[] = [], indices: number[] = [];
  for (const turn of [0, Math.PI / 2]) {
    const part = card.clone().rotateY(turn), base = positions.length / 3;
    positions.push(...part.attributes.position.array); uvs.push(...part.attributes.uv.array);
    for (let i = 0; i < 4; i++) normals.push(0, 1, 0);
    indices.push(...Array.from(part.index!.array, (i) => i + base));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  const material = new THREE.MeshLambertMaterial({ map: tuftTexture(), alphaTest: 0.4, side: THREE.DoubleSide });
  const reach = { value: 1 }, lods: THREE.LOD[] = [];
  material.onBeforeCompile = (shader) => {
    shader.uniforms.reach = reach;
    shader.vertexShader = `uniform float reach;\n${shader.vertexShader}`.replace('#include <project_vertex>', /* glsl */`
      // Encolhe com a distância, para surgir sem salto.
      float away = distance((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz, cameraPosition.xz);
      transformed *= 1.0 - smoothstep(38.0 * reach, 72.0 * reach, away);
      #include <project_vertex>`);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  const perChunk = Math.round(TUFT_CHUNK / spacing);
  for (let first = 0; first < nodes.length; first += perChunk) {
    const middle = nodes[Math.min(nodes.length - 1, first + (perChunk >> 1))];
    const matrices: THREE.Matrix4[] = [];
    for (let i = first; i < Math.min(first + perChunk, nodes.length); i++) for (const side of [1, -1]) {
      const node = nodes[i], inner = side === 1 ? node.left : node.right, outer = side === 1 ? node.wallLeft : node.wallRight;
      const escape = side === 1 ? node.escapeLeft : node.escapeRight;
      // Nas áreas de escape medidas não há grama: é asfalto e brita até o muro.
      if (escape) continue;
      const gravel = !TRACK.scenery.runoffs && -side * node.curvature > 1 / 150;
      for (let k = 0; k < TUFTS_PER_METER * spacing; k++) {
        // Mais tufos junto da zebra e ao pé do muro, onde o cortador não chega.
        const from = inner + 1.35, to = gravel ? Math.min(outer, inner + 2.9) : outer - 0.4;
        if (to < from) continue;
        const spread = random(), t = random() < 0.45 ? 1 - spread * spread * 0.2 : spread;
        const lateral = side * (from + (to - from) * t), point = offsetPoint(node, lateral), ahead = random() * spacing;
        const size = 0.55 + random() * 0.75;
        dummy.position.set(point.x + node.tx * ahead - middle.x, groundY(node, lateral) + node.grade * ahead - 0.05 - middle.y, point.z + node.tz * ahead - middle.z);
        dummy.rotation.y = random() * 6.28;
        dummy.scale.set(size, size * (0.7 + random() * 0.6), size);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
    }
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color.setHSL(0.17 + random() * 0.07, 0.3, 0.78 + random() * 0.2));
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    const lod = new THREE.LOD();
    lod.position.set(middle.x, middle.y, middle.z);
    // Nos retrovisores os tufos não fazem falta, e são muitos.
    mesh.layers.set(NOT_IN_MIRRORS);
    lod.addLevel(mesh, 0).addLevel(new THREE.Object3D(), TUFT_REACH);
    scene.add(lod);
    lods.push(lod);
  }
  return (scale: number) => {
    reach.value = Math.max(scale, 0.01);
    for (const lod of lods) { lod.visible = scale > 0; lod.levels[1].distance = TUFT_REACH * scale; }
  };
}
