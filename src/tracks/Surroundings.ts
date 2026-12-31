import * as THREE from 'three';
import {
  INTERLAGOS_BUILDINGS, INTERLAGOS_LAKE, INTERLAGOS_TERRAIN,
} from './interlagosData';
import { NURBURGRING_BUILDINGS, NURBURGRING_TERRAIN } from './nurburgringData';
import { SPA_BUILDINGS, SPA_TERRAIN } from './spaData';
import { groundY, offsetPoint, type Track, type TrackNode } from './Track';
import { TRACK, type TrackId } from './trackConfigs';
import { createRandom, smoothstep } from './sceneTools';

/** Largura plana ao lado do muro antes de o chão seguir o relevo natural. */
const SHOULDER = 4;
const PADDOCK = 48;
const BLEND = 40;
const CELL = 14;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface Terrain { x: number; y: number; width: number; depth: number; cell: number; /** Sem relevo próprio, o chão continua o da pista. */ height: ((x: number, z: number) => number) | null }
/** Chão em volta de uma pista sem grade de altitudes: margem e lado de cada quadrado, em metros. */
const AROUND = { margin: 300, cell: 20 };

/** Relevo medido em volta de cada pista que o tem. */
const RELIEF: Partial<Record<TrackId, typeof INTERLAGOS_TERRAIN>> = { interlagos: INTERLAGOS_TERRAIN, nurburgring: NURBURGRING_TERRAIN, spa: SPA_TERRAIN };

function createTerrain(track: Track): Terrain {
  const relief = RELIEF[track.id];
  if (!relief) {
    const xs = track.nodes.map(({ x }) => x), ys = track.nodes.map(({ z }) => -z), { margin, cell } = AROUND;
    const x = Math.min(...xs) - margin, y = Math.min(...ys) - margin;
    return { x, y, width: Math.max(...xs) + margin - x, depth: Math.max(...ys) + margin - y, cell, height: null };
  }
  const { x, y, step, columns, rows } = relief;
  const cell = track.id === 'interlagos' ? CELL : AROUND.cell;
  return { x, y, width: (columns - 1) * step, depth: (rows - 1) * step, cell, height: reliefHeights(relief) };
}

/** Relevo natural, da grade de altitudes. Fora dela, repete a borda. */
function reliefHeights({ x: x0, y: y0, step, columns, rows, heights }: typeof INTERLAGOS_TERRAIN) {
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

/** Se o nó fica no trecho dos boxes. */
function inPits(track: Track, index: number) {
  const { pits: [from, to], oldPits } = TRACK.scenery, count = track.nodes.length, i = index % count;
  const meters = (i > count / 2 ? i - count : i) * track.spacing;
  if (oldPits && meters >= oldPits[0] - 4 && meters <= oldPits[1]) return true;
  return meters >= Math.min(from - 4, 0) && meters <= to;
}

interface Probe { gap: number; road: number; shoulder: number }

function createProbe(track: Track) {
  const pits = track.nodes.map((_, i) => inPits(track, i));
  return (x: number, z: number): Probe => {
    let gap = Infinity, weights = 0, sum = 0, shoulder = SHOULDER;
    for (let i = 0; i < track.nodes.length; i += 2) {
      const node = track.nodes[i];
      const dx = x - node.x, dz = z - node.z;
      const left = dx * node.tz - dz * node.tx > 0;
      const distance = Math.sqrt(dx * dx + dz * dz) - (left ? node.wallLeft : node.wallRight);
      if (distance < gap) {
        gap = distance;
        shoulder = left === (TRACK.scenery.pitSide === 1) && pits[i] ? PADDOCK : SHOULDER;
      }
      const near = Math.max(distance, 0.5);
      const weight = 1 / (near * near * near * near);
      weights += weight; sum += weight * groundY(node, left ? Infinity : -Infinity);
    }
    return { gap, road: sum / weights, shoulder };
  };
}

/** Terreno: malha geral, mais uma faixa que liga cada muro ao relevo em volta. */
export function addTerrain(scene: THREE.Scene, track: Track, material: THREE.Material): Ground {
  const terrain = createTerrain(track), hasCity = track.id === 'interlagos', probe = createProbe(track);
  const blended = (x: number, z: number, { gap, road, shoulder }: Probe) =>
    (terrain.height ? lerp(road, terrain.height(x, z), smoothstep(shoulder, shoulder + BLEND, gap)) : road);

  const grass = new THREE.Color(0xffffff), town = new THREE.Color(0xd8b8a8);
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  const color = new THREE.Color(), random = createRandom(11);
  const vertex = (x: number, y: number, z: number, gap: number) => {
    color.copy(grass).lerp(town, hasCity ? smoothstep(110, 210, gap) : 0).multiplyScalar(0.9 + random() * 0.14);
    positions.push(x, y, z); uvs.push(x, z); colors.push(color.r, color.g, color.b);
  };

  const lake = hasCity ? parsePairs(INTERLAGOS_LAKE.outline) : [];
  const inLake = (x: number, z: number) => {
    let inside = false;
    for (let i = 0, j = lake.length - 1; i < lake.length; j = i++) {
      const a = lake[i], b = lake[j];
      if ((a.y > -z) !== (b.y > -z) && x < ((b.x - a.x) * (-z - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };

  const axis = (from: number, length: number) => {
    const count = Math.round(length / terrain.cell);
    // Duas fileiras largas a mais em cada ponta, para o chão ir até a neblina.
    return [from - 900, from - 300, ...Array.from({ length: count + 1 }, (_, i) => from + (i * length) / count),
      from + length + 300, from + length + 900];
  };
  const xs = axis(terrain.x, terrain.width), ys = axis(terrain.y, terrain.depth);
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
      const flat = side === TRACK.scenery.pitSide && inPits(track, i) ? PADDOCK : SHOULDER;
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
        const height = d === 0 ? groundY(node, side * Infinity) : blended(point.x, point.z, p);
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
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  scene.add(mesh);

  if (lake.length) addLake(scene, lake);

  return {
    height: (x, z) => blended(x, z, probe(x, z)),
    gap: (x, z) => probe(x, z).gap,
  };
}

function addLake(scene: THREE.Scene, lake: THREE.Vector2[]) {
  const water = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape(lake)).rotateX(-Math.PI / 2),
    new THREE.MeshPhongMaterial({ color: 0x3f5d68, specular: 0xbfd0da, shininess: 60 }),
  );
  water.position.y = INTERLAGOS_LAKE.level;
  scene.add(water);
}

function parsePairs(text: string) {
  return text.trim().split(/\s+/).map((pair) => {
    const [x, y] = pair.split(',').map(Number);
    return new THREE.Vector2(x, y);
  });
}

export interface Block { x: number; z: number; width: number; depth: number; angle: number; height: number; /** Prédio grande e claro: hotel, com janelas, ou pavilhão. */ modern?: 'hotel' | 'hall' }

function parseBlocks(text: string, unknownHeight: () => number): Block[] {
  return text.trim().split(/\s+/).map((entry) => {
    const [x, y, width, depth, angle, height] = entry.split(',').map(Number);
    return { x, z: -y, width, depth, angle: (angle * Math.PI) / 180, height: height || unknownHeight() };
  });
}

/** Hotéis, pavilhões e casas em volta de Nürburgring, nas posições reais. */
export const nurburgringBuildings = (): Block[] => parseBlocks(NURBURGRING_BUILDINGS, () => 6).map((block) => ({
  ...block, modern: block.height > 15 ? 'hotel' : block.width * block.depth > 1500 ? 'hall' : undefined,
}));

/** Hotéis, escola de pilotagem e casas em volta de Spa, nas posições reais. */
export const spaBuildings = (): Block[] => parseBlocks(SPA_BUILDINGS, () => 6).map((block) => ({
  ...block, modern: block.width * block.depth > 900 ? 'hall' : undefined,
}));

/** Bairros em volta: prédios reais até 300 m e blocos genéricos mais longe. */
export function createCity(ground: Ground): Block[] {
  const random = createRandom(554);
  const blocks: Block[] = parseBlocks(INTERLAGOS_BUILDINGS, () => 3 + random() * 5).filter((block) => ground.gap(block.x, block.z) > Math.max(block.width, block.depth) / 2 + 6);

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

const WINDOWS = 4;

/** Dezesseis janelas diferentes: cortinas, esquadrias, reflexos e aparelhos de ar. */
function windowTexture() {
  const cell = 64, canvas = document.createElement('canvas');
  canvas.width = canvas.height = cell * WINDOWS;
  const c = canvas.getContext('2d')!, random = createRandom(64);
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 260; i++) {
    // Manchas de chuva e reboco.
    c.fillStyle = `rgba(90,84,74,${0.02 + random() * 0.05})`;
    c.fillRect(random() * canvas.width, random() * canvas.height, 2 + random() * 14, 10 + random() * 60);
  }
  for (let row = 0; row < WINDOWS; row++) for (let column = 0; column < WINDOWS; column++) {
    c.save(); c.translate(column * cell, row * cell);
    c.fillStyle = 'rgba(70,66,60,.35)'; c.fillRect(0, 61, cell, 2);
    c.fillStyle = '#f2f1ec'; c.fillRect(14, 13, 36, 34);
    const glass = c.createLinearGradient(0, 16, 0, 44);
    glass.addColorStop(0, ['#7d93a6', '#5f7486', '#8ba0b0'][Math.floor(random() * 3)]); glass.addColorStop(1, '#27323b');
    c.fillStyle = glass; c.fillRect(17, 16, 30, 28);
    if (random() < 0.45) { c.fillStyle = `rgba(226,214,190,${0.4 + random() * 0.4})`; c.fillRect(17, 16, random() < 0.5 ? 13 : 30, 8 + random() * 18); }
    c.fillStyle = '#d8d6cf'; c.fillRect(31, 16, 2, 28);
    c.fillStyle = 'rgba(40,38,36,.5)'; c.fillRect(14, 47, 36, 2);
    if (random() < 0.25) { c.fillStyle = '#d5d7d8'; c.fillRect(22, 50, 15, 9); c.fillStyle = '#6d7276'; c.fillRect(24, 52, 7, 5); }
    c.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Chapa ondulada dos galpões. Uma repetição vale 8 metros. */
function sheetTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const c = canvas.getContext('2d')!, random = createRandom(12);
  c.fillStyle = '#dfe2e3'; c.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 8) { c.fillStyle = 'rgba(60,68,74,.28)'; c.fillRect(x, 0, 3, 128); }
  c.fillStyle = 'rgba(50,56,60,.4)'; c.fillRect(0, 62, 256, 2); c.fillRect(0, 126, 256, 2);
  for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(112,82,58,${random() * 0.1})`; c.fillRect(random() * 256, random() * 128, 3 + random() * 9, 20 + random() * 60); }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Todos os prédios em três malhas: paredes com janelas, galpões e telhados. */
export function addCity(scene: THREE.Scene, ground: Ground, blocks: Block[]) {
  const random = createRandom(23);
  const wallColors = [0xe3ddd0, 0xd2c3ab, 0xc58f6d, 0xb7785a, 0xcfd2d3, 0xe9e7e1, 0xb9b1a4].map((c) => new THREE.Color(c));
  const pale = new THREE.Color(0xe4e6e6);
  const roofColors = [0xa4583b, 0xb06a49, 0x8f8d88, 0xa9a7a1, 0x7e4a38].map((c) => new THREE.Color(c));
  const walls = { position: [] as number[], uv: [] as number[], color: [] as number[], index: [] as number[] };
  const sheds = { position: [] as number[], uv: [] as number[], color: [] as number[], index: [] as number[] };
  const roofs = { position: [] as number[], color: [] as number[], index: [] as number[] };
  for (const { x, z, width, depth, angle, height, modern } of blocks) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      const u = (a * width) / 2, v = (b * depth) / 2;
      return { x: x + u * c - v * s, z: z - (u * s + v * c) };
    });
    const levels = corners.map((corner) => ground.height(corner.x, corner.z));
    const bottom = Math.min(...levels) - 1.5, top = levels.reduce((sum, y) => sum + y, 0) / 4 + height;
    const picked = wallColors[Math.floor(random() * wallColors.length)], wall = modern ? pale : picked;
    const roof = height > 14 ? roofColors[3] : roofColors[Math.floor(random() * roofColors.length)];
    const shade = 0.85 + random() * 0.15;
    const large = width * depth > 1500 && modern !== 'hotel', target = large ? sheds : walls;
    corners.forEach((from, i) => {
      const to = corners[(i + 1) % 4], n = target.position.length / 3, wide = i % 2 ? depth : width;
      const u = large ? wide / 8 : Math.max(1, Math.round(wide / 3.4)) / WINDOWS;
      const v = (top - bottom) / (large ? 8 : 3 * WINDOWS);
      target.position.push(from.x, bottom, from.z, to.x, bottom, to.z, to.x, top, to.z, from.x, top, from.z);
      target.uv.push(0, -v, u, -v, u, 0, 0, 0);
      for (let k = 0; k < 4; k++) {
        // Mais escuro junto ao chão.
        const light = shade * (k < 2 ? 0.72 : 1);
        target.color.push(wall.r * light, wall.g * light, wall.b * light);
      }
      target.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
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
  build(sheds, sheetTexture());
  build(roofs, null);
}

const GARAGES = 4;

/** Quatro boxes: vidro e sacada em cima, testeira numerada e garagem iluminada embaixo. */
function garageTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 2048; canvas.height = 512;
  const c = canvas.getContext('2d')!, random = createRandom(70), bay = canvas.width / GARAGES;
  c.fillStyle = '#e9ebee'; c.fillRect(0, 0, canvas.width, 512);
  const glass = c.createLinearGradient(0, 36, 0, 176);
  glass.addColorStop(0, '#9fbad0'); glass.addColorStop(0.45, '#4d6b83'); glass.addColorStop(1, '#22323f');
  c.fillStyle = glass; c.fillRect(0, 36, canvas.width, 140);
  for (let x = 0; x < canvas.width; x += bay / 6) { c.fillStyle = '#dfe3e6'; c.fillRect(x, 36, 6, 140); }
  // Guarda-corpo da sacada.
  c.fillStyle = '#aab2ba'; c.fillRect(0, 192, canvas.width, 10);
  c.fillStyle = 'rgba(70,80,90,.55)'; for (let x = 0; x < canvas.width; x += 16) c.fillRect(x, 160, 3, 34);
  c.fillStyle = '#d6dade'; c.fillRect(0, 156, canvas.width, 5);
  c.fillStyle = '#1f5c3b'; c.fillRect(0, 226, canvas.width, 44);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let i = 0; i < GARAGES; i++) {
    const x = i * bay;
    c.fillStyle = '#f3f1ea'; c.font = 'italic 900 32px -apple-system, "Helvetica Neue", Arial, sans-serif';
    c.fillText(i % 2 ? 'INTERLAB' : 'RACING LAB', x + bay / 2, 249);
    const inside = c.createLinearGradient(0, 286, 0, 512);
    inside.addColorStop(0, '#59626b'); inside.addColorStop(0.3, '#39424b'); inside.addColorStop(1, '#14181c');
    c.fillStyle = inside; c.fillRect(x + 36, 284, bay - 72, 228);
    // Lâmpadas, armários e pneus no fundo da garagem.
    c.fillStyle = '#fff6da'; for (const k of [0.25, 0.5, 0.75]) c.fillRect(x + 36 + (bay - 72) * k - 38, 296, 76, 6);
    const team = ['#e4520f', '#2f6fb0', '#d9b32a', '#b9342c'][i];
    c.fillStyle = team; c.fillRect(x + 60, 350, bay - 120, 12);
    for (let k = 0; k < 7; k++) { c.fillStyle = k % 2 ? '#b9c0c6' : '#8b949c'; c.fillRect(x + 66 + k * 56, 400 + random() * 16, 46, 112); }
    c.fillStyle = '#0c0d0f'; for (let k = 0; k < 5; k++) { c.beginPath(); c.ellipse(x + 90 + k * 26, 492, 15, 20, 0, 0, 7); c.fill(); }
    c.fillStyle = team; c.fillRect(x + 6, 300, 22, 90);
    c.fillStyle = '#ffffff'; c.font = '800 24px -apple-system, Arial, sans-serif'; c.fillText(String(i + 1), x + 17, 345);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Boxes ao longo da reta e as passarelas que cruzam a pista. */
export function addPitBuilding(scene: THREE.Scene, track: Track, asphalt: THREE.Material) {
  const { pits, oldPits, footbridges } = TRACK.scenery;
  addPitRow(scene, track, asphalt, pits, footbridges);
  if (oldPits) addPitRow(scene, track, asphalt, oldPits, []);
}

function addPitRow(
  scene: THREE.Scene, track: Track, asphalt: THREE.Material, [from, to]: readonly [number, number], footbridges: readonly number[],
) {
  const first = Math.round(from / track.spacing), last = Math.round(to / track.spacing);
  const nodeAt = (index: number) => track.nodes[(index + track.nodes.length) % track.nodes.length];
  const setback = 12, depth = 17, height = 9.5, side = TRACK.scenery.pitSide;
  const wall = (node: TrackNode) => (side === 1 ? node.wallLeft : node.wallRight);
  const strip = (
    a: { lateral: number; y: number }, b: { lateral: number; y: number }, material: THREE.Material, inMeters = false,
  ) => {
    const position: number[] = [], uv: number[] = [], index: number[] = [];
    for (let i = first; i <= last; i += 2) {
      const node = nodeAt(i);
      for (const [k, { lateral, y }] of [a, b].entries()) {
        const point = offsetPoint(node, side * (wall(node) + lateral));
        position.push(point.x, groundY(node, side * Infinity) + y, point.z);
        if (inMeters) uv.push(point.x, point.z);
        // Do lado direito a textura corre ao contrário, para os letreiros não saírem espelhados.
        else uv.push((side * (i - first) * track.spacing) / (7 * GARAGES), k);
      }
      const n = position.length / 3 - 2;
      if (i + 2 > last) continue;
      if (side === 1) index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
      else index.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = !inMeters;
    scene.add(mesh);
  };
  const white = new THREE.MeshLambertMaterial({ color: 0xe4e7f0, emissive: 0x20262e, side: THREE.DoubleSide });
  strip({ lateral: 0.7, y: 0.02 }, { lateral: setback, y: 0.02 }, asphalt, true);
  strip({ lateral: setback, y: 0 }, { lateral: setback, y: height },
    new THREE.MeshLambertMaterial({ map: garageTexture(), side: THREE.DoubleSide }));
  strip({ lateral: setback - 3.5, y: height }, { lateral: setback + depth, y: height + 0.6 }, white);
  strip({ lateral: setback + depth, y: height + 0.6 }, { lateral: setback + depth, y: -1 }, white);

  const upright = (node: TrackNode, lateral: number, y: number, size: [number, number, number]) => {
    const point = offsetPoint(node, lateral);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), white);
    mesh.position.set(point.x, groundY(node, lateral) + y, point.z);
    mesh.rotation.y = Math.atan2(-node.tx, -node.tz);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  for (const index of [first, last - ((last - first) % 2)]) {
    const node = nodeAt(index);
    upright(node, side * (wall(node) + setback + depth / 2), height / 2, [depth, height, 0.4]);
  }
  for (const meters of footbridges) {
    const bridge = track.nodes[Math.round(meters / track.spacing)];
    const left = bridge.wallLeft + 3, right = bridge.wallRight + 3;
    upright(bridge, (left - right) / 2, 11.2, [left + right, 0.7, 4]);
    for (const edge of [-1.9, 1.9]) {
      const node = track.nodes[Math.round((meters + edge) / track.spacing)];
      upright(node, (left - right) / 2, 12.1, [left + right, 1.2, 0.12]);
    }
    for (const lateral of [left, -right]) upright(bridge, lateral, 5, [1.2, 13, 3.4]);
  }
}

/** Viaduto do oval antigo de Monza: um tabuleiro de concreto por cima da pista, com aterro dos dois lados. */
export function addOvalBridge(scene: THREE.Scene, track: Track, meters: number) {
  const node = track.nodes[Math.round(meters / track.spacing)];
  const concrete = new THREE.MeshLambertMaterial({ color: 0xa9a59a });
  const bank = new THREE.MeshLambertMaterial({ color: 0x7c8358 });
  const box = (lateral: number, y: number, size: [number, number, number], material: THREE.Material) => {
    const point = offsetPoint(node, lateral);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(point.x, groundY(node, lateral) + y, point.z);
    mesh.rotation.y = Math.atan2(-node.tx, -node.tz);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  const width = 11, clear = 5.2, slab = 0.9, reach = 55;
  const left = node.wallLeft + 1, right = node.wallRight + 1;
  box((left - right) / 2, clear + slab / 2, [left + right + reach * 2, slab, width], concrete);
  for (const edge of [-1, 1]) {
    // Mureta dos dois lados do tabuleiro.
    const rail = new THREE.Mesh(new THREE.BoxGeometry(left + right + reach * 2, 0.9, 0.35), concrete);
    const point = offsetPoint(node, (left - right) / 2);
    rail.position.set(point.x + node.tx * edge * (width / 2 - 0.2), node.y + clear + slab + 0.45, point.z + node.tz * edge * (width / 2 - 0.2));
    rail.rotation.y = Math.atan2(-node.tx, -node.tz);
    rail.castShadow = true;
    scene.add(rail);
  }
  for (const [side, wall] of [[1, left], [-1, right]] as const) {
    box(side * (wall + 0.6), clear / 2 - 1, [1.2, clear + 2, width], concrete);
    box(side * (wall + 1.2 + (reach - 1.2) / 2), clear / 2 - 1, [reach - 1.2, clear + 2, width - 0.6], bank);
  }
}
