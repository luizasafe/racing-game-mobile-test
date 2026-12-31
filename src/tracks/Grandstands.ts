import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom } from './sceneTools';
import { groundY, offsetPoint, type Track } from './Track';
import { TRACK } from './trackConfigs';

const ROWS = 10, LENGTH = 26, DEPTH = 1.5, RISE = 0.8;
const ROOF_HEIGHT = 12.5;
/** Fileiras de público diferentes na textura. */
const STRIPS = 4;

/** Torcida recortada: cabeças, ombros, braços erguidos, bonés e bandeiras. */
function crowdTexture() {
  const width = 1024, strip = 64, canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = strip * STRIPS;
  const c = canvas.getContext('2d')!, random = createRandom(77);
  c.fillStyle = 'rgba(70,70,72,0.01)'; c.fillRect(0, 0, width, canvas.height);
  const shirts = ['#e3bd2e', '#2c8748', '#e6e5df', '#b9342c', '#2f5fa8', '#e3bd2e', '#23262b', '#7d868e', '#d96a2a', '#5a8fc4', '#f0efe9'];
  const skins = ['#7c4f34', '#c08f6c', '#4f3324', '#d9ab88', '#9a6a4a'];
  for (let row = 0; row < STRIPS; row++) for (let x = 8; x < width - 12; x += 19 + random() * 5) {
    if (random() < 0.13) continue;
    const base = (row + 1) * strip, tall = 38 + random() * 14, top = base - tall;
    const shirt = shirts[Math.floor(random() * shirts.length)], skin = skins[Math.floor(random() * skins.length)];
    if (random() < 0.16) {
      c.strokeStyle = skin; c.lineWidth = 4;
      c.beginPath(); c.moveTo(x - 6, top + 18); c.lineTo(x - 10 + random() * 4, top - 4); c.moveTo(x + 6, top + 18); c.lineTo(x + 9 - random() * 4, top - 5); c.stroke();
    }
    c.fillStyle = shirt; c.beginPath(); c.roundRect(x - 9, top + 13, 18, tall, 6); c.fill();
    c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(x + 3, top + 15, 6, tall);
    c.fillStyle = skin; c.beginPath(); c.ellipse(x, top + 7, 5, 6.4, 0, 0, 7); c.fill();
    c.fillStyle = random() < 0.35 ? shirts[Math.floor(random() * shirts.length)] : ['#1d1713', '#3a2a1e', '#0f0f10'][Math.floor(random() * 3)];
    c.beginPath(); c.ellipse(x, top + 3.6, 5.4, 4, 0, Math.PI, 0); c.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Degraus de concreto com uma fileira de assentos coloridos em cada um. */
function standTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 64;
  const c = canvas.getContext('2d')!, random = createRandom(9);
  c.fillStyle = '#9b9c9c'; c.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(50,48,46,${random() * 0.12})`; c.fillRect(random() * 512, random() * 64, 2 + random() * 12, 2 + random() * 14); }
  for (let x = 3; x < 512; x += 10) { c.fillStyle = '#3f74ad'; c.fillRect(x, 4, 8, 22); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(x, 20, 8, 6); }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Cada módulo é montado uma vez, com x para trás (longe da pista) e z ao longo dela. */
export function addGrandstands(scene: THREE.Scene, track: Track) {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const back = ROWS * DEPTH, half = LENGTH / 2;
  const merge = (parts: THREE.BufferGeometry[]) => { const merged = mergeGeometries(parts); parts.forEach((part) => part.dispose()); return merged; };

  const steps = merge(Array.from({ length: ROWS }, (_, r) => {
    const face = new THREE.PlaneGeometry(LENGTH, RISE).rotateY(-Math.PI / 2).translate(r * DEPTH, r * RISE + 0.9 + RISE / 2, 0);
    return face;
  }));
  const treads = merge([
    ...Array.from({ length: ROWS }, (_, r) => box(DEPTH, 0.06, LENGTH, (r + 0.5) * DEPTH, (r + 1) * RISE + 0.87, 0)),
    // Mureta da frente, fundo e laterais.
    box(0.25, 2.4, LENGTH, -0.15, -0.2, 0), box(0.3, ROWS * RISE + 5, LENGTH, back + 0.15, (ROWS * RISE) / 2 + 0.6, 0),
    ...[-1, 1].flatMap((end) => Array.from({ length: ROWS }, (_, r) =>
      box(DEPTH, (r + 1) * RISE + 3, 0.2, (r + 0.5) * DEPTH, ((r + 1) * RISE + 3) / 2 - 2.1, end * (half - 0.1)))),
  ]);
  const people = merge(Array.from({ length: ROWS }, (_, r) => {
    const row = new THREE.PlaneGeometry(LENGTH - 0.8, 1.2).rotateY(-Math.PI / 2).translate((r + 0.55) * DEPTH, (r + 1) * RISE + 1.45, 0);
    const { uv } = row.attributes, strip = (r * 3 + 1) % STRIPS;
    // Fileiras alternadas usam a textura ao contrário, para não repetir.
    for (let i = 0; i < uv.count; i++) uv.setXY(i, r % 2 ? 1 - uv.getX(i) : uv.getX(i), (strip + uv.getY(i)) / STRIPS);
    return row;
  }));
  const steel = merge([-half + 0.5, -half / 3, half / 3, half - 0.5].flatMap((z) => [
    box(0.28, ROOF_HEIGHT + 1.5, 0.28, back - 0.3, ROOF_HEIGHT / 2 - 0.7, z),
    box(back + 1.4, 0.34, 0.2, back / 2 - 0.5, ROOF_HEIGHT - 0.35, z),
    box(0.16, 6.4, 0.16, 0, 0, 0).rotateZ(1.05).translate(back - 3, ROOF_HEIGHT - 2.1, z),
  ]));
  const roof = merge([box(back + 2.4, 0.16, LENGTH, back / 2 - 0.6, ROOF_HEIGHT, 0), box(0.12, 0.95, LENGTH, -1.8, ROOF_HEIGHT - 0.2, 0)]);

  const { stands } = TRACK.scenery;
  const groups = stands.map(({ side, at }) => ({
    side, nodes: at.map((meters) => track.nodes[(Math.round(meters / track.spacing) + track.nodes.length) % track.nodes.length]),
  }));
  const place = new THREE.Object3D();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, castShadow: boolean) => {
    // Cada trecho em um grupo separado: só se desenha o que está à vista.
    for (const { side, nodes: group } of groups) {
      const mesh = new THREE.InstancedMesh(geometry, material, group.length);
      group.forEach((node, i) => {
        const point = offsetPoint(node, side * ((side === 1 ? node.wallLeft : node.wallRight) + 4.6));
        place.position.set(point.x, groundY(node, side * Infinity), point.z);
        place.rotation.y = Math.atan2(-node.tx, -node.tz) + (side === 1 ? Math.PI : 0);
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
      });
      mesh.castShadow = castShadow; mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
  };
  add(steps, new THREE.MeshLambertMaterial({ map: standTexture(), side: THREE.DoubleSide }), false);
  add(treads, new THREE.MeshLambertMaterial({ color: 0xa9aaa8 }), true);
  add(people, new THREE.MeshLambertMaterial({ map: crowdTexture(), alphaTest: 0.45, side: THREE.DoubleSide }), false);
  add(steel, new THREE.MeshLambertMaterial({ color: 0xd3d8dc }), false);
  // A cobertura é clara por baixo, onde só chega luz rebatida.
  add(roof, new THREE.MeshLambertMaterial({ color: 0xe6e9f2, emissive: 0x2c333d }), true);
}
