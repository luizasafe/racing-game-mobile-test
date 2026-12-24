import * as THREE from 'three';
import { TEAM } from './gt3Livery';

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  return { canvas, c: canvas.getContext('2d')! };
}

function finish(canvas: HTMLCanvasElement, repeat: boolean) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Fibra de carbono em sarja: fios claros e escuros em diagonal. Um lado = 4 fios. */
export function carbonTexture() {
  const cell = 16, { canvas, c } = canvasOf(cell * 4, cell * 4);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const across = (x + y) % 4 < 2;
    const shade = c.createLinearGradient(x * cell, y * cell, across ? x * cell : (x + 1) * cell, across ? (y + 1) * cell : y * cell);
    const [edge, middle] = across ? ['#24262b', '#3a3d44'] : ['#17181b', '#24262b'];
    shade.addColorStop(0, edge); shade.addColorStop(0.5, middle); shade.addColorStop(1, edge);
    c.fillStyle = shade; c.fillRect(x * cell, y * cell, cell, cell);
  }
  return finish(canvas, true);
}

/** Tecido antirreflexo do painel e do volante: quase liso, com pelo fino. */
export function flockTexture() {
  const size = 64, { canvas, c } = canvasOf(size, size), image = c.createImageData(size, size);
  let seed = 7;
  for (let i = 0; i < size * size; i++) {
    seed = (seed * 16807) % 2147483647;
    const light = 188 + (seed % 68);
    image.data.set([light, light, light, 255], i * 4);
  }
  c.putImageData(image, 0, 0);
  return finish(canvas, true);
}

export const CONSOLE = { width: 0.33, height: 0.235, columns: 5, rows: 3 };

/** Botões do console: cor da luz e nome. Nomes curtos, para ler no celular. */
const BUTTONS: ReadonlyArray<[string, string]> = [
  ['#e5342a', 'IGN'], ['#36c768', 'START'], ['#f2f3f5', 'LUZ'], ['#f2f3f5', 'FAROL'], ['#ffb320', 'ALERTA'],
  ['#39a0ff', 'LIMPA'], ['#39a0ff', 'VENT'], ['#39a0ff', 'DESEMB'], ['#ffb320', 'BOMBA'], ['#36c768', 'RÁDIO'],
];

/** Centro de cada posição do console, em fração da placa: x para a direita, y para baixo. */
export const consoleSpot = (column: number, row: number): [number, number] =>
  [(column + 0.5) / CONSOLE.columns * 0.92 + 0.04, 0.2 + row * 0.285];

/** Placa do console: carbono, nomes e botões iluminados por trás. */
export function consoleTexture(weave: THREE.CanvasTexture) {
  const width = 640, height = 456, { canvas, c } = canvasOf(width, height);
  c.fillStyle = c.createPattern(weave.image as HTMLCanvasElement, 'repeat')!;
  c.fillRect(0, 0, width, height);
  c.fillStyle = 'rgba(8,9,11,.45)'; c.fillRect(0, 0, width, height);
  c.strokeStyle = '#5b616b'; c.lineWidth = 5; c.strokeRect(6, 6, width - 12, height - 12);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const label = (value: string, x: number, y: number, size: number, colour: string) => {
    c.fillStyle = colour;
    c.font = `700 ${size}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    c.fillText(value, x, y);
  };
  BUTTONS.forEach(([colour, name], i) => {
    const [u, v] = consoleSpot(i % CONSOLE.columns, Math.floor(i / CONSOLE.columns));
    const x = u * width, y = v * height;
    c.fillStyle = '#050608'; c.fillRect(x - 46, y - 46, 92, 92);
    c.fillStyle = '#1a1d22'; c.fillRect(x - 38, y - 38, 76, 76);
    c.strokeStyle = colour; c.lineWidth = 6; c.strokeRect(x - 33, y - 33, 66, 66);
    label(name, x, y + 1, name.length > 5 ? 13 : name.length > 4 ? 16 : 19, '#ffffff');
  });
  ['FREIO', 'MAPA', 'TC', 'ABS', 'PAINEL'].forEach((name, column) => {
    const [u, v] = consoleSpot(column, 2);
    label(name, u * width, v * height + 66, 22, '#e6e9ee');
    c.strokeStyle = '#d6dae1'; c.lineWidth = 3;
    for (let k = -3; k <= 3; k++) {
      const angle = k * 0.6 - Math.PI / 2, x = u * width, y = v * height;
      c.beginPath(); c.moveTo(x + Math.cos(angle) * 39, y + Math.sin(angle) * 39); c.lineTo(x + Math.cos(angle) * 46, y + Math.sin(angle) * 46); c.stroke();
    }
  });
  return finish(canvas, false);
}

/** Placa com o nome do time, no painel do lado do passageiro. */
export function plaqueTexture(team = TEAM) {
  const { canvas, c } = canvasOf(512, 96);
  c.fillStyle = '#0b0c0f'; c.fillRect(0, 0, 512, 96);
  c.fillStyle = team.base; c.beginPath(); c.moveTo(0, 0); c.lineTo(92, 0); c.lineTo(62, 96); c.lineTo(0, 96); c.fill();
  c.textBaseline = 'middle';
  c.font = 'italic 900 58px -apple-system, "Helvetica Neue", Arial, sans-serif';
  c.fillStyle = '#ffffff'; c.fillText(team.number, 4, 52);
  c.font = 'italic 900 46px -apple-system, "Helvetica Neue", Arial, sans-serif';
  c.fillText('RACING LAB', 112, 52);
  c.fillStyle = team.accent; c.fillText('GT3', 412, 52);
  return finish(canvas, false);
}
