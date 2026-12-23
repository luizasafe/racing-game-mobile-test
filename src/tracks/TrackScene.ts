import * as THREE from 'three';
import { offsetPoint, WALL_THICKNESS, type Track, type TrackNode } from './Track';
import { createRandom, noiseTexture } from './sceneTools';
import { addCity, addPitBuilding, addTerrain, createCity, type Block, type Ground } from './Surroundings';

type Offset = (node: TrackNode) => number;
const CORNER = 1 / 130;

/** Faixa que acompanha a pista entre dois afastamentos laterais. */
function ribbon(
  track: Track, inner: Offset, outer: Offset, y: number,
  visible: (node: TrackNode, index: number) => boolean = () => true,
  color?: (index: number) => THREE.Color,
  yOuter = y,
) {
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  const count = track.nodes.length;
  for (let i = 0; i < count; i++) {
    const from = track.nodes[i], to = track.nodes[(i + 1) % count];
    if (!visible(from, i) || !visible(to, (i + 1) % count)) continue;
    const base = positions.length / 3;
    for (const node of [from, to]) for (const [offset, height] of [[inner(node), y], [outer(node), yOuter]]) {
      const point = offsetPoint(node, offset);
      positions.push(point.x, node.y + height, point.z);
      uvs.push(point.x / 4, point.z / 4);
      if (color) { const c = color(i); colors.push(c.r, c.g, c.b); }
    }
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (color) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function boardTexture(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 96;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#f4f4ef'; context.fillRect(0, 0, 128, 96);
  context.strokeStyle = '#b8322d'; context.lineWidth = 8; context.strokeRect(4, 4, 120, 88);
  context.fillStyle = '#15181d'; context.font = '800 52px -apple-system, sans-serif';
  context.textAlign = 'center'; context.textBaseline = 'middle';
  context.fillText(text, 64, 51);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Início das curvas que pedem freada forte, em índice de nó. */
export function findBrakingZones(track: Track) {
  const zones: number[] = [];
  const sharp = 1 / 45, count = track.nodes.length, straight = Math.round(130 / track.spacing);
  track.nodes.forEach((node, i) => {
    if (Math.abs(node.curvature) < sharp) return;
    for (let j = 1; j <= straight; j++) {
      if (Math.abs(track.nodes[(i - j + count) % count].curvature) >= sharp) return;
    }
    zones.push(i);
  });
  return zones;
}

export function addTrackScene(scene: THREE.Scene, track: Track) {
  const { nodes } = track;
  const double = { side: THREE.DoubleSide };
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, receiveShadow = true) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = receiveShadow;
    scene.add(mesh);
    return mesh;
  };

  const ground = addTerrain(scene, track);
  const verge = new THREE.MeshLambertMaterial({ map: noiseTexture('#5f7a45', 34, 0.16), ...double });
  add(ribbon(track, (node) => node.wallLeft, (node) => node.left, -0.05), verge);
  add(ribbon(track, (node) => -node.right, (node) => -node.wallRight, -0.05), verge);

  // Brita no lado de fora das curvas.
  const gravel = new THREE.MeshLambertMaterial({ map: noiseTexture('#b7a47e', 46, 1), ...double });
  for (const side of [1, -1]) {
    const wall: Offset = (node) => side * (side === 1 ? node.wallLeft : node.wallRight);
    const edge: Offset = (node) => side * ((side === 1 ? node.left : node.right) + 3);
    add(ribbon(track, edge, wall, 0.004, (node) =>
      -side * node.curvature > CORNER && Math.abs(wall(node)) - Math.abs(edge(node)) > 3), gravel);
  }

  add(
    ribbon(track, (node) => node.left, (node) => -node.right, 0.02),
    new THREE.MeshLambertMaterial({ map: noiseTexture('#3b3e43', 26, 1), ...double }),
  );

  const paint = new THREE.MeshLambertMaterial({ color: 0xeeece4, ...double });
  const curbMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, ...double });
  const red = new THREE.Color(0xc23a30), white = new THREE.Color(0xeeece4);
  const barrierMaterial = new THREE.MeshLambertMaterial({ color: 0xc9ccd0, ...double });
  const barrierTop = new THREE.MeshLambertMaterial({ vertexColors: true, ...double });
  const blue = new THREE.Color(0x24538f);
  for (const side of [1, -1]) {
    const edge = (extra: number): Offset => (node) => side * ((side === 1 ? node.left : node.right) + extra);
    const wall = (extra: number): Offset => (node) => side * ((side === 1 ? node.wallLeft : node.wallRight) + extra);
    add(ribbon(track, edge(-0.35), edge(-0.15), 0.035), paint);
    add(ribbon(track, edge(0), edge(1.2), 0.03, (node) => Math.abs(node.curvature) > CORNER,
      (i) => (i % 2 ? red : white), 0.07), curbMaterial);
    add(ribbon(track, wall(0), wall(0.001), 0, undefined, undefined, 0.95), barrierMaterial).castShadow = true;
    add(ribbon(track, wall(0), wall(WALL_THICKNESS), 0.95, undefined,
      (i) => (Math.floor(i / 4) % 2 ? blue : white)), barrierTop);
  }

  // Linha de largada quadriculada e colchetes do grid.
  const place = (object: THREE.Object3D, node: TrackNode, lateral: number, y: number) => {
    const point = offsetPoint(node, lateral);
    object.position.set(point.x, node.y + y, point.z);
    object.rotation.y = Math.atan2(-node.tx, -node.tz);
  };
  const start = nodes[0], squares = 16, size = (start.left + start.right) / squares;
  const tile = new THREE.PlaneGeometry(size, 0.7).rotateX(-Math.PI / 2);
  const tiles = new THREE.InstancedMesh(tile, new THREE.MeshLambertMaterial(), squares * 2);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < squares * 2; i++) {
    const row = Math.floor(i / squares), column = i % squares;
    place(dummy, start, start.left - (column + 0.5) * size, 0.04);
    dummy.position.x += start.tx * row * 0.7; dummy.position.z += start.tz * row * 0.7;
    dummy.updateMatrix();
    tiles.setMatrixAt(i, dummy.matrix);
    tiles.setColorAt(i, new THREE.Color((row + column) % 2 ? 0xf4f4ef : 0x15181d));
  }
  scene.add(tiles);
  const slots = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6, 0.18).rotateX(-Math.PI / 2), paint, 12);
  for (let i = 0; i < 12; i++) {
    const node = nodes[nodes.length - Math.round((8 + i * 8) / track.spacing)];
    place(dummy, node, i % 2 ? 3 : -3, 0.04);
    dummy.updateMatrix();
    slots.setMatrixAt(i, dummy.matrix);
  }
  scene.add(slots);

  // Pórtico da largada.
  const steel = new THREE.MeshLambertMaterial({ color: 0x2a3442 });
  const gantryLeft = start.wallLeft + 0.8, gantryRight = start.wallRight + 0.8;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(gantryLeft + gantryRight, 1.1, 0.6), steel);
  place(beam, start, (gantryLeft - gantryRight) / 2, 11);
  scene.add(beam);
  for (const lateral of [gantryLeft, -gantryRight]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 11.5, 0.5), steel);
    place(post, start, lateral, 5.75);
    scene.add(post);
  }

  // Placas de distância antes das freadas fortes, do lado de fora da curva.
  const boardGeometry = new THREE.PlaneGeometry(1.9, 1.4);
  const boards = [150, 100, 50].map((distance) => ({
    distance, material: new THREE.MeshBasicMaterial({ map: boardTexture(String(distance)), ...double }),
  }));
  for (const zone of findBrakingZones(track)) for (const { distance, material } of boards) {
    const node = nodes[(zone - Math.round(distance / track.spacing) + nodes.length) % nodes.length];
    const side = nodes[zone].curvature > 0 ? -1 : 1;
    const board = new THREE.Mesh(boardGeometry, material);
    place(board, node, side * ((side === 1 ? node.wallLeft : node.wallRight) + 0.4), 1.9);
    scene.add(board);
  }

  addRubber(track, add);
  addPitBuilding(scene, track);
  addGrandstands(scene, track, place);
  const city = createCity(ground);
  addCity(scene, ground, city);
  addTrees(scene, ground, track, city);
}

/** Asfalto emborrachado: trilho escuro por onde os carros passam e marcas de freada. */
function addRubber(track: Track, add: (geometry: THREE.BufferGeometry, material: THREE.Material) => THREE.Mesh) {
  const { nodes } = track, count = nodes.length, reach = Math.round(36 / track.spacing);
  const line = nodes.map((node, i) => {
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += nodes[(i + k + count) % count].curvature;
    const room = (sum > 0 ? node.left : node.right) - 2.4;
    return room * Math.tanh((sum / (reach * 2 + 1)) * 90);
  });
  const layer = (opacity: number, order: number) => new THREE.MeshLambertMaterial({
    color: 0x16181b, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -order, polygonOffsetUnits: -order,
  });
  const shifted = (extra: number) => {
    const offsets = new Map(nodes.map((node, i) => [node, line[i] + extra]));
    return (node: TrackNode) => offsets.get(node)!;
  };
  add(ribbon(track, shifted(2.1), shifted(-2.1), 0.024), layer(0.2, 1));
  add(ribbon(track, shifted(1.2), shifted(-1.2), 0.027), layer(0.24, 2));
  const braking = new Set<number>(), length = Math.round(85 / track.spacing);
  for (const zone of findBrakingZones(track)) {
    for (let k = 0; k <= length; k++) braking.add((zone - k + count) % count);
  }
  for (const lateral of [-0.95, 0.65]) {
    add(ribbon(track, shifted(lateral + 0.3), shifted(lateral), 0.03, (_, i) => braking.has(i)), layer(0.4, 3));
  }
}

/** Público visto de longe: pontos coloridos sobre fundo escuro. */
function crowdTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 16;
  const context = canvas.getContext('2d')!, random = createRandom(77);
  context.fillStyle = '#3a4048'; context.fillRect(0, 0, 256, 16);
  const shirts = ['#e8c33a', '#2f8a4c', '#e9e9e4', '#c23a30', '#2f5fa8', '#e8c33a', '#1c1f24'];
  for (let x = 0; x < 256; x += 8) {
    if (random() < 0.18) continue;
    context.fillStyle = shirts[Math.floor(random() * shirts.length)]; context.fillRect(x + 1, 5, 6, 11);
    context.fillStyle = ['#8a5a3c', '#c99872', '#5a3a28'][Math.floor(random() * 3)]; context.fillRect(x + 2, 0, 4, 5);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addGrandstands(
  scene: THREE.Scene, track: Track,
  place: (object: THREE.Object3D, node: TrackNode, lateral: number, y: number) => void,
) {
  const rows = 10, length = 26, depth = 1.5;
  const concrete = new THREE.MeshLambertMaterial({ color: 0x8b929b });
  const crowd = new THREE.MeshLambertMaterial({ map: crowdTexture() });
  const roof = new THREE.MeshLambertMaterial({ color: 0xe8eaed });
  const step = new THREE.BoxGeometry(depth, 4, length);
  const people = new THREE.BoxGeometry(0.5, 0.7, length - 1);
  const cover = new THREE.BoxGeometry(rows * depth + 1, 0.25, length);
  // Arquibancadas da reta, na posição real, e as da Reta Oposta.
  const stations = [-56, -28, 0, 28, 62, 90, 118, 146, 174, 202, 230, 258, 760, 788, 816, 844];
  const spots = stations.map((meters) => {
    const node = track.nodes[(Math.round(meters / track.spacing) + track.nodes.length) % track.nodes.length];
    return { node, base: node.wallRight + 5 };
  });
  const steps = new THREE.InstancedMesh(step, concrete, spots.length * rows);
  const seats = new THREE.InstancedMesh(people, crowd, spots.length * rows);
  const covers = new THREE.InstancedMesh(cover, roof, spots.length);
  const dummy = new THREE.Object3D();
  const put = (mesh: THREE.InstancedMesh, index: number, node: TrackNode, lateral: number, y: number) => {
    place(dummy, node, lateral, y);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  };
  spots.forEach(({ node, base }, s) => {
    for (let r = 0; r < rows; r++) {
      const lateral = -(base + r * depth);
      put(steps, s * rows + r, node, lateral, r * 0.8 - 0.8);
      put(seats, s * rows + r, node, lateral, 1.5 + r * 0.8);
    }
    put(covers, s, node, -(base + (rows - 1) * depth / 2), 12.5);
  });
  scene.add(steps, seats, covers);
}

function addTrees(scene: THREE.Scene, ground: Ground, track: Track, city: Block[]) {
  const random = createRandom(1940), { nodes } = track;
  const spots: Array<{ x: number; z: number; scale: number }> = [];
  for (let attempt = 0; attempt < 2400 && spots.length < 420; attempt++) {
    const node = nodes[Math.floor(random() * nodes.length)];
    const x = node.x + (random() * 2 - 1) * 190, z = node.z + (random() * 2 - 1) * 190;
    const gap = ground.gap(x, z);
    if (gap < 20 || gap > 170) continue;
    // A área dos boxes e das arquibancadas fica livre.
    if (nodes.slice(0, 150).some((other) => Math.hypot(other.x - x, other.z - z) < 75)) continue;
    if (city.some((block) => Math.hypot(block.x - x, block.z - z) < Math.max(block.width, block.depth) / 2 + 4)) continue;
    spots.push({ x, z, scale: 0.8 + random() * 0.9 });
  }
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 2.6, 5), new THREE.MeshLambertMaterial({ color: 0x5b4632 }), spots.length);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.3, 1), new THREE.MeshLambertMaterial(), spots.length);
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  spots.forEach(({ x, z, scale }, i) => {
    dummy.scale.setScalar(scale);
    const base = ground.height(x, z) - 0.2;
    dummy.position.set(x, base + 1.3 * scale, z); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = base + 4.2 * scale; dummy.updateMatrix(); crowns.setMatrixAt(i, dummy.matrix);
    crowns.setColorAt(i, color.setHSL(0.27 + random() * 0.06, 0.3 + random() * 0.12, 0.2 + random() * 0.09));
  });
  scene.add(trunks, crowns);
}
