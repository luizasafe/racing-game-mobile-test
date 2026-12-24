import * as THREE from 'three';
import { QUALITY } from './quality';
import { createRandom } from '../tracks/sceneTools';

// Texturas do chão geradas ao carregar. Todas se repetem sem emenda.

const SIZE = 512;

function finish(canvas: HTMLCanvasElement, color: boolean) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = QUALITY.anisotropy;
  return texture;
}

function createCanvas(fill: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d')!;
  context.fillStyle = fill; context.fillRect(0, 0, SIZE, SIZE);
  return { canvas, context };
}

/** Repete o desenho nas bordas, para a emenda não aparecer. */
function wrapped(context: CanvasRenderingContext2D, x: number, y: number, reach: number, draw: () => void) {
  for (const dx of x < reach ? [0, SIZE] : x > SIZE - reach ? [0, -SIZE] : [0]) {
    for (const dy of y < reach ? [0, SIZE] : y > SIZE - reach ? [0, -SIZE] : [0]) {
      context.setTransform(1, 0, 0, 1, x + dx, y + dy);
      draw();
    }
  }
}

/** Ruído suave em várias escalas, de 0 a 1. */
function softNoise(seed: number, cells: number, octaves: number) {
  const values = new Float32Array(SIZE * SIZE), random = createRandom(seed);
  let amount = 0.5;
  for (let o = 0; o < octaves; o++, cells *= 2, amount /= 2) {
    const grid = Float32Array.from({ length: cells * cells }, () => random());
    for (let y = 0; y < SIZE; y++) {
      const v = (y / SIZE) * cells, r = Math.floor(v), below = ((r + 1) % cells) * cells, row = r * cells;
      const fv = v - r, tv = fv * fv * (3 - 2 * fv);
      for (let x = 0; x < SIZE; x++) {
        const u = (x / SIZE) * cells, c = Math.floor(u), next = (c + 1) % cells;
        const fu = u - c, tu = fu * fu * (3 - 2 * fu);
        const top = grid[row + c] + (grid[row + next] - grid[row + c]) * tu;
        const bottom = grid[below + c] + (grid[below + next] - grid[below + c]) * tu;
        values[y * SIZE + x] += (top + (bottom - top) * tv) * amount;
      }
    }
  }
  return values;
}

/** Relevo fino a partir das alturas: a luz do sol passa a desenhar os grãos. */
function normalTexture(heights: Float32Array, strength: number) {
  const { canvas, context } = createCanvas('#8080ff');
  const image = context.getImageData(0, 0, SIZE, SIZE);
  const at = (x: number, y: number) => heights[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const length = Math.hypot(dx, dy, 1);
    image.data.set([(dx / length) * 127 + 128, (dy / length) * 127 + 128, 127 / length + 128], (y * SIZE + x) * 4);
  }
  context.putImageData(image, 0, 0);
  return finish(canvas, false);
}

/** Asfalto: pedras pequenas claras e escuras no betume. */
export function asphaltTextures() {
  const { canvas, context } = createCanvas('#5b5b5d');
  const random = createRandom(31), heights = new Float32Array(SIZE * SIZE);
  const stones = 15000;
  for (let i = 0; i < stones; i++) {
    const x = random() * SIZE, y = random() * SIZE, radius = 0.8 + random() * random() * 2.6;
    const light = 62 + random() * 62 + (random() < 0.06 ? 45 : 0), warm = random() * 7;
    context.fillStyle = `rgba(${light + warm},${light + warm * 0.6},${light},.72)`;
    wrapped(context, x, y, 4, () => { context.beginPath(); context.ellipse(0, 0, radius, radius * (0.6 + random() * 0.4), random() * 3, 0, 7); context.fill(); });
    const reach = Math.ceil(radius);
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const height = 1 - (dx * dx + dy * dy) / (radius * radius);
      if (height <= 0) continue;
      const index = ((Math.floor(y + dy) + SIZE) % SIZE) * SIZE + ((Math.floor(x + dx) + SIZE) % SIZE);
      heights[index] = Math.max(heights[index], Math.sqrt(height) * (0.5 + radius * 0.2));
    }
  }
  return { map: finish(canvas, true), normalMap: normalTexture(heights, 0.8) };
}

/** Grama vista de cima: milhares de folhas em tons diferentes. */
export function grassTexture() {
  const { canvas, context } = createCanvas('#4a5733');
  const random = createRandom(52), clumps = softNoise(9, 6, 3);
  for (let i = 0; i < 16000; i++) {
    const x = random() * SIZE, y = random() * SIZE, clump = clumps[Math.floor(y) * SIZE + Math.floor(x)];
    const angle = random() * 6.28, length = 5 + random() * 10, depth = i / 16000;
    const dry = random() < 0.09 + Math.max(0, clump - 0.5);
    const hue = dry ? 52 + random() * 10 : 76 + random() * 22;
    context.strokeStyle = `hsla(${hue},${dry ? 30 : 28 + random() * 12}%,${15 + depth * 13 + random() * 9 + clump * 8}%,.8)`;
    context.lineWidth = 0.8 + random() * 1.1;
    wrapped(context, x, y, 16, () => {
      context.beginPath(); context.moveTo(0, 0);
      context.quadraticCurveTo(Math.cos(angle) * length * 0.5, Math.sin(angle) * length * 0.5, Math.cos(angle + 0.5) * length, Math.sin(angle + 0.5) * length);
      context.stroke();
    });
  }
  return finish(canvas, true);
}

/** Brita das áreas de escape. */
export function gravelTexture() {
  const { canvas, context } = createCanvas('#8d7a5c');
  const random = createRandom(88);
  for (let i = 0; i < 7000; i++) {
    const x = random() * SIZE, y = random() * SIZE, radius = 1.5 + random() * 3.2, light = 42 + random() * 34;
    const turn = random() * 3, hue = 32 + random() * 10;
    wrapped(context, x, y, 7, () => {
      context.fillStyle = `hsl(${hue},22%,${light * 0.45}%)`;
      context.beginPath(); context.ellipse(-0.8, 0.9, radius, radius * 0.75, turn, 0, 7); context.fill();
      context.fillStyle = `hsl(${hue},24%,${light}%)`;
      context.beginPath(); context.ellipse(0, 0, radius, radius * 0.75, turn, 0, 7); context.fill();
    });
  }
  return finish(canvas, true);
}

/** Manchas largas e suaves, usadas para quebrar a repetição das outras texturas. */
export function patchTexture() {
  const { canvas, context } = createCanvas('#808080');
  const layers = [softNoise(3, 4, 5), softNoise(17, 8, 5), softNoise(41, 3, 6)];
  const image = context.getImageData(0, 0, SIZE, SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    layers.forEach((layer, c) => { image.data[i * 4 + c] = Math.max(0, Math.min(1, (layer[i] - 0.485) * 2.4 + 0.5)) * 255; });
  }
  context.putImageData(image, 0, 0);
  return finish(canvas, false);
}
