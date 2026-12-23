import * as THREE from 'three';
import {
  INTERLAGOS_BUILDINGS, INTERLAGOS_LAKE, INTERLAGOS_TERRAIN,
} from './interlagosData';
import { offsetPoint, type Track, type TrackNode } from './Track';
import { createRandom, noiseTexture, smoothstep } from './sceneTools';

/** Largura plana ao lado do muro antes de o chão seguir o relevo natural. */
const SHOULDER = 4;
const PADDOCK = 48;
const BLEND = 40;
const CELL = 14;
/** Trecho dos boxes, em metros a partir da largada, do lado esquerdo. */
export const PIT = { from: 4, to: 288 };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Relevo natural, da grade de altitudes. Fora dela, repete a borda. */
function createTerrain() {
  const { x: x0, y: y0, step, columns, rows, heights } = INTERLAGOS_TERRAIN;
  const values = heights.trim().split(/\s+/).map((value) => Number(value) / 10);
  return (x: number, z: number) => {
    const u = Math.max(0, Math.min(columns - 1.001, (x - x0) / step));
    const v = Math.max(0, Math.min(rows - 1.001, (-z - y0) / step));
    const c = Math.floor(u), r = Math.floor(v), i = r * columns + c;
    return lerp(
      lerp(values[i], values[i + 1], u - c),
      lerp(values[i + columns], values[i + columns + 1], u - c),
      v - r,
    );
  };
}

export interface Ground {
  /** Altura do chão, já encaixada na pista. */
  height(x: number, z: number): number;
  /** Distância até o muro mais próximo (negativa dentro da pista). */
  gap(x: number, z: number): number;
}

interface Probe { gap: number; road: number; shoulder: number }

function createProbe(track: Track) {
  const pitEnd = PIT.to / track.spacing;
  return (x: number, z: number): Probe => {
    let gap = Infinity, weights = 0, sum = 0, shoulder = SHOULDER;
    for (let i = 0; i < track.nodes.length; i += 2) {
      const node = track.nodes[i];
      const dx = x - node.x, dz = z - node.z;
      const left = dx * node.tz - dz * node.tx > 0;
      const distance = Math.sqrt(dx * dx + dz * dz) - (left ? node.wallLeft : node.wallRight);
      if (distance < gap) {
        gap = distance;
        shoulder = left && i <= pitEnd ? PADDOCK : SHOULDER;
      }
      const near = Math.max(distance, 0.5);
      const weight = 1 / (near * near * near * near);
      weights += weight; sum += weight * node.y;
    }
    return { gap, road: sum / weights, shoulder };
  };
}

/** Terreno: malha geral, mais uma faixa que liga cada muro ao relevo em volta. */
export function addTerrain(scene: THREE.Scene, track: Track): Ground {
  const terrain = createTerrain(), probe = createProbe(track);
  const blended = (x: number, z: number, { gap, road, shoulder }: Probe) =>
    lerp(road, terrain(x, z), smoothstep(shoulder, shoulder + BLEND, gap));

  const grass = new THREE.Color(0xffffff), town = new THREE.Color(0xd8b8a8);
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  const color = new THREE.Color(), random = createRandom(11);
  const vertex = (x: number, y: number, z: number, gap: number) => {
    color.copy(grass).lerp(town, smoothstep(110, 210, gap)).multiplyScalar(0.9 + random() * 0.14);
    positions.push(x, y, z); uvs.push(x / 26, z / 26); colors.push(color.r, color.g, color.b);
  };

  const lake = parsePairs(INTERLAGOS_LAKE.outline);
  const inLake = (x: number, z: number) => {
    let inside = false;
    for (let i = 0, j = lake.length - 1; i < lake.length; j = i++) {
      const a = lake[i], b = lake[j];
      if ((a.y > -z) !== (b.y > -z) && x < ((b.x - a.x) * (-z - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };

  const { x: x0, y: y0, step, columns: dataColumns, rows: dataRows } = INTERLAGOS_TERRAIN;
  const axis = (from: number, length: number) => {
    const count = Math.round(length / CELL);
    // Duas fileiras largas a mais em cada ponta, para o chão ir até a neblina.
    return [from - 900, from - 300, ...Array.from({ length: count + 1 }, (_, i) => from + (i * length) / count),
      from + length + 300, from + length + 900];
  };
  const xs = axis(x0, (dataColumns - 1) * step), ys = axis(y0, (dataRows - 1) * step);
  const natural: number[] = [];
  for (const y of ys) for (const x of xs) {
    const z = -y, p = probe(x, z);
    let height = blended(x, z, p);
    natural.push(height);
    // Perto da pista quem aparece é a faixa; a malha geral passa por baixo.
    if (p.gap < p.shoulder + 20) height = Math.min(height, p.road) - 1.6;
    if (inLake(x, z)) height = Math.min(height, INTERLAGOS_LAKE.level - 1.2);
    vertex(x, height, z, p.gap);
  }
  for (let r = 0; r + 1 < ys.length; r++) for (let c = 0; c + 1 < xs.length; c++) {
    const i = r * xs.length + c;
    indices.push(i, i + 1, i + xs.length, i + 1, i + xs.length + 1, i + xs.length);
  }

  const count = track.nodes.length;
  for (const side of [1, -1]) {
    const base = positions.length / 3, rings = 6;
    for (let i = 0; i <= count; i += 2) {
      const node = track.nodes[i % count];
      const wall = side === 1 ? node.wallLeft : node.wallRight;
      const flat = side === 1 && i % count <= PIT.to / track.spacing ? PADDOCK : SHOULDER;
      // Entre dois trechos vizinhos, cada faixa passa pouco do meio do caminho.
      const reach = (wanted: number) => {
        let free = 0;
        for (let d = 3; d <= wanted; d += 3) {
          const point = offsetPoint(node, side * (wall + d));
          const { gap } = probe(point.x, point.z);
          if (gap < d - 7 || gap < 1) break;
          free = d;
        }
        return free;
      };
      const limit = reach(flat + BLEND);
      for (const target of [0, flat, flat + 9, flat + 18, flat + 28, flat + 38]) {
        const d = Math.min(target, limit);
        const point = offsetPoint(node, side * (wall + d));
        const p = probe(point.x, point.z);
        const height = d === 0 ? node.y : blended(point.x, point.z, p);
        vertex(point.x, height - (target > flat + 30 ? 0.5 : 0.05), point.z, p.gap);
      }
    }
    for (let i = 0; i < count / 2; i++) for (let r = 0; r + 1 < rings; r++) {
      const n = base + i * rings + r;
      if (side === 1) indices.push(n, n + rings, n + 1, n + 1, n + rings, n + rings + 1);
      else indices.push(n, n + 1, n + rings, n + 1, n + rings + 1, n + rings);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // A malha geral afunda perto da pista; a luz usa o relevo sem esse degrau.
  const normals = geometry.getAttribute('normal'), normal = new THREE.Vector3();
  for (let r = 0; r < ys.length; r++) for (let c = 0; c < xs.length; c++) {
    const w = Math.max(c - 1, 0), e = Math.min(c + 1, xs.length - 1);
    const s = Math.max(r - 1, 0), n = Math.min(r + 1, ys.length - 1);
    normal.set(
      -(natural[r * xs.length + e] - natural[r * xs.length + w]) / (xs[e] - xs[w]), 1,
      (natural[n * xs.length + c] - natural[s * xs.length + c]) / (ys[n] - ys[s]),
    ).normalize();
    normals.setXYZ(r * xs.length + c, normal.x, normal.y, normal.z);
  }
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
    map: noiseTexture('#5f7a45', 34, 1), vertexColors: true, side: THREE.DoubleSide,
  }));
  mesh.receiveShadow = true;
  scene.add(mesh);

  const water = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape(lake)).rotateX(-Math.PI / 2),
    new THREE.MeshPhongMaterial({ color: 0x3f5d68, specular: 0xbfd0da, shininess: 60 }),
  );
  water.position.y = INTERLAGOS_LAKE.level;
  scene.add(water);

  return {
    height: (x, z) => blended(x, z, probe(x, z)),
    gap: (x, z) => probe(x, z).gap,
  };
}

function parsePairs(text: string) {
  return text.trim().split(/\s+/).map((pair) => {
    const [x, y] = pair.split(',').map(Number);
    return new THREE.Vector2(x, y);
  });
}

export interface Block { x: number; z: number; width: number; depth: number; angle: number; height: number }

/** Bairros em volta: prédios reais até 300 m e blocos genéricos mais longe. */
export function createCity(ground: Ground): Block[] {
  const random = createRandom(554);
  const blocks: Block[] = INTERLAGOS_BUILDINGS.trim().split(/\s+/).map((entry) => {
    const [x, y, width, depth, angle, height] = entry.split(',').map(Number);
    return { x, z: -y, width, depth, angle: (angle * Math.PI) / 180, height: height || 3 + random() * 5 };
  }).filter((block) => ground.gap(block.x, block.z) > Math.max(block.width, block.depth) / 2 + 6);

  const { x: x0, y: y0, step, columns, rows } = INTERLAGOS_TERRAIN;
  for (let i = 0; i < 2600; i++) {
    const x = x0 - 250 + random() * (columns * step + 500), z = -(y0 - 250 + random() * (rows * step + 500));
    if (ground.gap(x, z) < 290) continue;
    const tower = random() < 0.09;
    blocks.push({
      x, z, angle: random() * 0.4,
      width: tower ? 14 + random() * 8 : 9 + random() * 14,
      depth: tower ? 14 + random() * 8 : 8 + random() * 12,
      height: tower ? 28 + random() * 40 : 4 + random() * 7,
    });
  }
  return blocks;
}

function windowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff'; context.fillRect(0, 0, 64, 64);
  context.fillStyle = '#59636c'; context.fillRect(18, 16, 28, 28);
  context.fillStyle = '#d9d9d6'; context.fillRect(16, 45, 32, 3);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Todos os prédios em duas malhas: paredes e telhados. */
export function addCity(scene: THREE.Scene, ground: Ground, blocks: Block[]) {
  const random = createRandom(23);
  const wallColors = [0xe3ddd0, 0xd2c3ab, 0xc58f6d, 0xb7785a, 0xcfd2d3, 0xe9e7e1, 0xb9b1a4].map((c) => new THREE.Color(c));
  const roofColors = [0xa4583b, 0xb06a49, 0x8f8d88, 0xa9a7a1, 0x7e4a38].map((c) => new THREE.Color(c));
  const walls = { position: [] as number[], uv: [] as number[], color: [] as number[], index: [] as number[] };
  const roofs = { position: [] as number[], color: [] as number[], index: [] as number[] };
  for (const { x, z, width, depth, angle, height } of blocks) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      const u = (a * width) / 2, v = (b * depth) / 2;
      return { x: x + u * c - v * s, z: z - (u * s + v * c) };
    });
    const levels = corners.map((corner) => ground.height(corner.x, corner.z));
    const bottom = Math.min(...levels) - 1.5, top = levels.reduce((sum, y) => sum + y, 0) / 4 + height;
    const wall = wallColors[Math.floor(random() * wallColors.length)];
    const roof = height > 14 ? roofColors[3] : roofColors[Math.floor(random() * roofColors.length)];
    const shade = 0.85 + random() * 0.15;
    corners.forEach((from, i) => {
      const to = corners[(i + 1) % 4], n = walls.position.length / 3;
      const windows = Math.max(1, Math.round((i % 2 ? depth : width) / 3.4)), floors = (top - bottom) / 3;
      walls.position.push(from.x, bottom, from.z, to.x, bottom, to.z, to.x, top, to.z, from.x, top, from.z);
      // Galpões grandes não têm janelas: a textura fica parada num ponto branco.
      if (width * depth > 1500) walls.uv.push(0, 0, 0, 0, 0, 0, 0, 0);
      else walls.uv.push(0, -floors, windows, -floors, windows, 0, 0, 0);
      for (let k = 0; k < 4; k++) walls.color.push(wall.r * shade, wall.g * shade, wall.b * shade);
      walls.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    });
    const n = roofs.position.length / 3;
    for (const corner of corners) {
      roofs.position.push(corner.x, top, corner.z);
      roofs.color.push(roof.r * shade, roof.g * shade, roof.b * shade);
    }
    roofs.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const build = (data: { position: number[]; color: number[]; index: number[]; uv?: number[] }, map: THREE.Texture | null) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
    if (data.uv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
    geometry.setIndex(data.index);
    geometry.computeVertexNormals();
    scene.add(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, map })));
  };
  build(walls, windowTexture());
  build(roofs, null);
}

function garageTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 256;
  const context = canvas.getContext('2d')!;
  // Andar de cima: vidro e sacada. Embaixo: porta da garagem e testeira.
  context.fillStyle = '#e9ebee'; context.fillRect(0, 0, 256, 256);
  context.fillStyle = '#40576a'; context.fillRect(0, 18, 256, 70);
  context.fillStyle = '#e9ebee'; for (const x of [60, 124, 188, 252]) context.fillRect(x, 18, 5, 70);
  context.fillStyle = '#aab2ba'; context.fillRect(0, 98, 256, 6);
  context.fillStyle = '#1f5c3b'; context.fillRect(0, 116, 256, 18);
  context.fillStyle = '#1b2026'; context.fillRect(18, 142, 220, 114);
  context.fillStyle = '#39424b'; context.fillRect(18, 142, 220, 14);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Boxes ao longo da reta e a passarela que cruza a pista antes do S do Senna. */
export function addPitBuilding(scene: THREE.Scene, track: Track) {
  const first = Math.round(PIT.from / track.spacing), last = Math.round(PIT.to / track.spacing);
  const setback = 12, depth = 17, height = 9.5;
  const strip = (
    a: { lateral: number; y: number }, b: { lateral: number; y: number }, material: THREE.Material,
  ) => {
    const position: number[] = [], uv: number[] = [], index: number[] = [];
    for (let i = first; i <= last; i += 2) {
      const node = track.nodes[i];
      for (const [k, { lateral, y }] of [a, b].entries()) {
        const point = offsetPoint(node, node.wallLeft + lateral);
        position.push(point.x, node.y + y, point.z);
        uv.push(((i - first) * track.spacing) / 7, k);
      }
      const n = position.length / 3 - 2;
      if (i + 2 <= last) index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  const white = new THREE.MeshLambertMaterial({ color: 0xe4e7ea, side: THREE.DoubleSide });
  const asphalt = new THREE.MeshLambertMaterial({ color: 0x4a4d52, side: THREE.DoubleSide });
  strip({ lateral: 0.7, y: 0.02 }, { lateral: setback, y: 0.02 }, asphalt);
  strip({ lateral: setback, y: 0 }, { lateral: setback, y: height },
    new THREE.MeshLambertMaterial({ map: garageTexture(), side: THREE.DoubleSide }));
  strip({ lateral: setback - 3.5, y: height }, { lateral: setback + depth, y: height + 0.6 }, white);
  strip({ lateral: setback + depth, y: height + 0.6 }, { lateral: setback + depth, y: -1 }, white);

  const upright = (node: TrackNode, lateral: number, y: number, size: [number, number, number]) => {
    const point = offsetPoint(node, lateral);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), white);
    mesh.position.set(point.x, node.y + y, point.z);
    mesh.rotation.y = Math.atan2(-node.tx, -node.tz);
    scene.add(mesh);
  };
  for (const index of [first, last - ((last - first) % 2)]) {
    const node = track.nodes[index];
    upright(node, node.wallLeft + setback + depth / 2, height / 2, [depth, height, 0.4]);
  }
  const bridge = track.nodes[Math.round(300 / track.spacing)];
  const left = bridge.wallLeft + 3, right = bridge.wallRight + 3;
  upright(bridge, (left - right) / 2, 11.2, [left + right, 0.7, 4]);
  for (const edge of [-1.9, 1.9]) {
    const node = track.nodes[Math.round((300 + edge) / track.spacing)];
    upright(node, (left - right) / 2, 12.1, [left + right, 1.2, 0.12]);
  }
  for (const lateral of [left, -right]) upright(bridge, lateral, 5, [1.2, 13, 3.4]);
}

/** Céu com degradê até a cor da neblina no horizonte. */
export function createSky(horizon: THREE.ColorRepresentation) {
  const geometry = new THREE.SphereGeometry(900, 24, 12);
  const low = new THREE.Color(horizon), high = new THREE.Color(0x3f78b5), color = new THREE.Color();
  const position = geometry.getAttribute('position'), colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    color.copy(low).lerp(high, smoothstep(0.02, 0.75, position.getY(i) / 900));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false,
  }));
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  // A cúpula acompanha a câmera: parada na largada, saía do alcance de visão no resto da volta.
  sky.onBeforeRender = (_renderer, _scene, camera) => sky.matrixWorld.copyPosition(camera.matrixWorld);
  return sky;
}
