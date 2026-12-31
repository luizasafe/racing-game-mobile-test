import * as THREE from 'three';
import { groundY, offsetPoint, ROAD_LIFT, type Track, type TrackNode } from './Track';
import { addMirrorTrack } from './mirrorTrack';
import { ribbon, type Offset } from './ribbon';
import { addBarriers, addGrassTufts } from './Trackside';
import { addGrandstands } from './Grandstands';
import { addCity, addOvalBridge, addPitBuilding, addTerrain, createCity, nurburgringBuildings, spaBuildings } from './Surroundings';
import { addForest } from './Forest';
import { addTrees } from './Trees';
import { TRACK } from './trackConfigs';
import { createGroundMaterials, type GroundMaterials } from '../graphics/groundMaterials';

const CORNER = 1 / 130;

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

function radarTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#14171c'; context.fillRect(0, 0, 256, 128);
  context.strokeStyle = '#ffb320'; context.lineWidth = 10; context.strokeRect(5, 5, 246, 118);
  context.fillStyle = '#f4f4ef'; context.font = 'italic 900 62px -apple-system, sans-serif';
  context.textAlign = 'center'; context.textBaseline = 'middle';
  context.fillText('RADAR', 128, 67, 220);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Início das curvas que pedem freada forte, em índice de nó. */
export function findBrakingZones(track: Track) {
  const zones: number[] = [];
  const sharp = 1 / TRACK.scenery.brakingRadius, count = track.nodes.length, straight = Math.round(130 / track.spacing);
  track.nodes.forEach((node, i) => {
    if (Math.abs(node.curvature) < sharp) return;
    for (let j = 1; j <= straight; j++) {
      if (Math.abs(track.nodes[(i - j + count) % count].curvature) >= sharp) return;
    }
    zones.push(i);
  });
  return zones;
}

/** Desenha a pista e o que há em volta; devolve os materiais do chão, que mudam com a chuva. */
export function addTrackScene(scene: THREE.Scene, track: Track, reflections: THREE.Texture) {
  const { nodes } = track;
  const double = { side: THREE.DoubleSide };
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, receiveShadow = true) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = receiveShadow;
    scene.add(mesh);
    return mesh;
  };

  const materials = createGroundMaterials(reflections);
  const ground = addTerrain(scene, track, materials.terrain);
  add(ribbon(track, (node) => node.wallLeft, (node) => node.left, -0.05), materials.grass);
  add(ribbon(track, (node) => -node.right, (node) => -node.wallRight, -0.05), materials.grass);

  // Brita no lado de fora das curvas.
  if (TRACK.scenery.runoffs) addEscapes(track, add, materials);
  else for (const side of [1, -1]) {
    const wall: Offset = (node) => side * (side === 1 ? node.wallLeft : node.wallRight);
    const edge: Offset = (node) => side * ((side === 1 ? node.left : node.right) + 3);
    add(ribbon(track, edge, wall, 0.004, (node) =>
      -side * node.curvature > CORNER && Math.abs(wall(node)) - Math.abs(edge(node)) > 3), materials.gravel);
  }

  add(roadGeometry(track), materials.asphalt);

  const paint = new THREE.MeshLambertMaterial({ color: 0xeeece4, ...double });
  const curbMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, ...double });
  const [red, white] = (TRACK.scenery.kerbs ?? [0xc23a30, 0xeeece4]).map((color) => new THREE.Color(color));
  for (const side of [1, -1]) {
    const edge = (extra: number): Offset => (node) => side * ((side === 1 ? node.left : node.right) + extra);
    add(ribbon(track, edge(-0.35), edge(-0.15), 0.035), paint);
    add(ribbon(track, edge(0), edge(1.2), 0.03, (node) => Math.abs(node.curvature) > CORNER,
      (i) => (i % 2 ? red : white), 0.07), curbMaterial);
  }

  // Linha de largada quadriculada e colchetes do grid.
  const place = (object: THREE.Object3D, node: TrackNode, lateral: number, y: number) => {
    const point = offsetPoint(node, lateral);
    object.position.set(point.x, groundY(node, lateral) + y, point.z);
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
  beam.castShadow = true;
  scene.add(beam);
  for (const lateral of [gantryLeft, -gantryRight]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 11.5, 0.5), steel);
    place(post, start, lateral, 5.75);
    post.castShadow = true;
    scene.add(post);
  }

  // Placa do radar, sobre o muro da esquerda, de frente para quem vem.
  const trap = nodes[Math.round(TRACK.speedTrap / track.spacing)];
  const trapPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3, 0.16), steel);
  place(trapPost, trap, trap.wallLeft + 0.3, 1.5);
  trapPost.castShadow = true;
  const trapSign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), new THREE.MeshBasicMaterial({ map: radarTexture(), ...double }));
  place(trapSign, trap, trap.wallLeft + 0.3, 3.4);
  scene.add(trapPost, trapSign);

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

  addBarriers(scene, track, findBrakingZones(track));
  const setGrassReach = addGrassTufts(scene, track);
  addPitBuilding(scene, track, materials.apron);
  if (TRACK.scenery.ovalBridge !== null) addOvalBridge(scene, track, TRACK.scenery.ovalBridge);
  addGrandstands(scene, track);
  // Interlagos fica no meio da cidade; Nürburgring e Spa têm hotéis, pavilhões e casas.
  const city = track.id === 'interlagos' ? createCity(ground) : track.id === 'nurburgring' ? nurburgringBuildings() : track.id === 'spa' ? spaBuildings() : [];
  if (city.length) addCity(scene, ground, city);
  if (TRACK.scenery.forest) addForest(scene, track, ground);
  addTrees(scene, ground, track, city);
  addMirrorTrack(scene);
  return { setWet: materials.setWet, setGrassReach };
}

/** Áreas de escape medidas: asfalto na beira da pista e brita até o muro. */
function addEscapes(track: Track, add: (geometry: THREE.BufferGeometry, material: THREE.Material) => void, materials: GroundMaterials) {
  const flagPaint = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const flag = [0x1b1c1e, 0xd0a526, 0x9c2a2c].map((color) => new THREE.Color(color));
  for (const side of [1, -1] as const) {
    const escape = (node: TrackNode) => (side === 1 ? node.escapeLeft : node.escapeRight);
    const wall = (node: TrackNode) => (side === 1 ? node.wallLeft : node.wallRight);
    const edge = (node: TrackNode) => (side === 1 ? node.left : node.right);
    /** Até onde vai o asfalto, sem passar do muro. */
    const paved = (node: TrackNode) => Math.min(wall(node), edge(node) + (escape(node)?.paved ?? 0));
    // Onde há pintura, o asfalto só aparece entre ela e a zebra.
    const bare = (node: TrackNode) => (escape(node)?.flag ? Math.min(paved(node), edge(node) + 1.6) : paved(node));
    add(ribbon(track, (node) => side * edge(node), (node) => side * bare(node), 0.002, (node) => !!escape(node)), materials.apron);
    add(ribbon(track, (node) => side * paved(node), (node) => side * wall(node), 0.004,
      (node) => !!escape(node) && wall(node) - paved(node) > 0.5), materials.gravel);
    // Faixas pretas, amarelas e vermelhas ao longo da pista, com asfalto entre elas e a zebra.
    flag.forEach((color, k) => {
      const across = (part: number) => (node: TrackNode) => side * (edge(node) + 1.6 + (paved(node) - edge(node) - 1.6) * part);
      add(ribbon(track, across(k / 3), across((k + 1) / 3), 0.012, (node) => !!escape(node)?.flag && paved(node) - edge(node) > 3, () => color), flagPaint);
    });
  }
}

/** Asfalto, com os dados que o material usa para desenhar o traçado emborrachado e as freadas. */
function roadGeometry(track: Track) {
  const { nodes } = track, count = nodes.length, reach = Math.round(36 / track.spacing);
  const line = nodes.map((node, i) => {
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += nodes[(i + k + count) % count].curvature;
    const room = (sum > 0 ? node.left : node.right) - 2.4;
    return room * Math.tanh((sum / (reach * 2 + 1)) * 90);
  });
  const braking = new Float32Array(count), length = Math.round(95 / track.spacing);
  for (const zone of findBrakingZones(track)) for (let k = 0; k <= length; k++) {
    // Surge aos poucos e fica mais forte perto da curva.
    braking[(zone - k + count) % count] = Math.min(1, (length - k) / (length * 0.5));
  }
  const positions: number[] = [], uvs: number[] = [], road: number[] = [], edge: number[] = [], indices: number[] = [];
  for (let i = 0; i <= count; i++) {
    const node = nodes[i % count];
    // O centro também tem um ponto, para a distância até a borda valer dos dois lados.
    for (const lateral of [node.left, 0, -node.right]) {
      const point = offsetPoint(node, lateral);
      positions.push(point.x, groundY(node, lateral) + ROAD_LIFT, point.z);
      uvs.push(point.x, point.z);
      road.push(lateral, line[i % count], braking[i % count], i * track.spacing);
      edge.push(lateral === 0 ? Math.min(node.left, node.right) : 0);
    }
    if (i === count) break;
    const n = i * 3;
    for (const k of [n, n + 1]) indices.push(k, k + 1, k + 3, k + 1, k + 4, k + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('road', new THREE.Float32BufferAttribute(road, 4));
  geometry.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
