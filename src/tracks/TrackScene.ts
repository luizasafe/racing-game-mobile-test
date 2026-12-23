import * as THREE from 'three';
import { offsetPoint, WALL_THICKNESS, type Track, type TrackNode } from './Track';

type Offset = (node: TrackNode) => number;
const CORNER = 1 / 130;

/** Gerador com semente: o cenário é igual em toda carga. */
function createRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noiseTexture(base: string, spread: number, repeat: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d')!;
  context.fillStyle = base;
  context.fillRect(0, 0, 128, 128);
  const image = context.getImageData(0, 0, 128, 128);
  const random = createRandom(7);
  for (let i = 0; i < image.data.length; i += 4) {
    const shift = (random() - 0.5) * spread;
    for (let c = 0; c < 3; c++) image.data[i + c] += shift;
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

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
      positions.push(point.x, height, point.z);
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
  const { nodes, bounds } = track;
  const double = { side: THREE.DoubleSide };
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, receiveShadow = true) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = receiveShadow;
    scene.add(mesh);
    return mesh;
  };

  const ground = add(
    new THREE.PlaneGeometry(bounds.halfX * 2, bounds.halfZ * 2),
    new THREE.MeshLambertMaterial({ map: noiseTexture('#55703f', 34, bounds.halfX / 5) }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(bounds.centerX, -0.05, bounds.centerZ);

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
    object.position.set(point.x, y, point.z);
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
  place(beam, start, (gantryLeft - gantryRight) / 2, 7);
  scene.add(beam);
  for (const lateral of [gantryLeft, -gantryRight]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7.5, 0.5), steel);
    place(post, start, lateral, 3.75);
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

  addGrandstands(scene, track, place);
  addTrees(scene, track);
}

function distanceToTrack(track: Track, x: number, z: number) {
  let best = Infinity;
  for (let i = 0; i < track.nodes.length; i += 4) {
    const node = track.nodes[i];
    best = Math.min(best, Math.hypot(node.x - x, node.z - z) - Math.max(node.wallLeft, node.wallRight));
  }
  return best;
}

function addGrandstands(
  scene: THREE.Scene, track: Track,
  place: (object: THREE.Object3D, node: TrackNode, lateral: number, y: number) => void,
) {
  const rows = 7, length = 26, depth = 1.5;
  const concrete = new THREE.MeshLambertMaterial({ color: 0x8b929b });
  const crowd = new THREE.MeshLambertMaterial({ map: noiseTexture('#7d7f86', 230, 1) });
  const roof = new THREE.MeshLambertMaterial({ color: 0xe8eaed });
  const step = new THREE.BoxGeometry(depth, 0.8, length);
  const people = new THREE.BoxGeometry(0.5, 0.7, length - 1);
  const cover = new THREE.BoxGeometry(rows * depth + 1, 0.25, length);
  const stations = [-150, -120, -90, -60, 20, 50, 80, 110, 140, 640, 670];
  const spots = stations.flatMap((meters) => {
    const node = track.nodes[(Math.round(meters / track.spacing) + track.nodes.length) % track.nodes.length];
    const base = node.wallRight + 5;
    const back = offsetPoint(node, -(base + rows * depth));
    return distanceToTrack(track, back.x, back.z) > 5 ? [{ node, base }] : [];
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
      put(steps, s * rows + r, node, lateral, 0.8 + r * 0.8);
      put(seats, s * rows + r, node, lateral, 1.5 + r * 0.8);
    }
    put(covers, s, node, -(base + (rows - 1) * depth / 2), 10);
  });
  scene.add(steps, seats, covers);
}

function addTrees(scene: THREE.Scene, track: Track) {
  const random = createRandom(1940), { bounds } = track;
  const spots: Array<{ x: number; z: number; scale: number }> = [];
  for (let attempt = 0; attempt < 1500 && spots.length < 420; attempt++) {
    const x = bounds.centerX + (random() * 2 - 1) * (bounds.halfX - 60);
    const z = bounds.centerZ + (random() * 2 - 1) * (bounds.halfZ - 60);
    const gap = distanceToTrack(track, x, z);
    if (gap > 22 && gap < 170) spots.push({ x, z, scale: 0.8 + random() * 0.9 });
  }
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 2.6, 5), new THREE.MeshLambertMaterial({ color: 0x5b4632 }), spots.length);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.3, 1), new THREE.MeshLambertMaterial(), spots.length);
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  spots.forEach(({ x, z, scale }, i) => {
    dummy.scale.setScalar(scale);
    dummy.position.set(x, 1.3 * scale, z); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 4.2 * scale; dummy.updateMatrix(); crowns.setMatrixAt(i, dummy.matrix);
    crowns.setColorAt(i, color.setHSL(0.27 + random() * 0.06, 0.3 + random() * 0.12, 0.2 + random() * 0.09));
  });
  scene.add(trunks, crowns);
}
