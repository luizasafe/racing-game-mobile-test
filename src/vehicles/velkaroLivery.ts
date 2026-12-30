import * as THREE from 'three';
import type { Team } from './gt3Livery';

// Pintura do Velkaro: faixas duplas do bico à traseira, número e patrocinadores fictícios.

/** Tela em metros: o alto do carro em cima e as duas laterais embaixo. */
const LENGTH = 4.8, SIDE = 1.2, TOP = 2, HEIGHT = TOP + SIDE * 2;
const WIDTH_PX = 2048;
const FONT = '-apple-system, "Helvetica Neue", Arial, sans-serif';

function toTexture(canvas: HTMLCanvasElement, anisotropy: number) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

function write(c: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, colour: string, { turn = 0, width = 4 } = {}) {
  c.save();
  c.translate(x, y); c.rotate(turn); c.scale(0.01, 0.01);
  c.fillStyle = colour;
  c.font = `italic 900 ${size * 100}px ${FONT}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(value, 0, size * 6, width * 100);
  c.restore();
}

/** Adesivo com o nome dentro de uma placa. */
function plate(c: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, height: number, back: string, ink: string, turn = 0) {
  c.save();
  c.translate(x, y); c.rotate(turn);
  c.fillStyle = back;
  c.beginPath(); c.roundRect(-width / 2, -height / 2, width, height, height * 0.18); c.fill();
  write(c, value, 0, 0, height * 0.72, ink, { width: width * 0.88 });
  c.restore();
}

function roundel(c: CanvasRenderingContext2D, x: number, y: number, radius: number, team: Team, turn = 0) {
  for (const [r, colour] of [[radius, team.dark], [radius * 0.93, '#f3f4f6']] as const) {
    c.fillStyle = colour;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  write(c, team.number, x, y, radius * 1.25, team.dark, { turn });
}

export function createVelkaroLivery(anisotropy: number, team: Team, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH_PX * scale; canvas.height = Math.round((canvas.width * HEIGHT) / LENGTH);
  const c = canvas.getContext('2d')!;
  c.fillStyle = team.base; c.fillRect(0, 0, canvas.width, canvas.height);
  c.scale(canvas.width / LENGTH, canvas.width / LENGTH);
  c.lineJoin = 'round';
  const seam = (points: [number, number][]) => {
    for (const [colour, width, shift] of [['rgba(255,255,255,.2)', 0.005, 0.006], ['rgba(5,6,9,.85)', 0.008, 0]] as const) {
      c.strokeStyle = colour; c.lineWidth = width;
      c.beginPath();
      points.forEach(([x, y], i) => (i ? c.lineTo(x + shift, y + shift) : c.moveTo(x + shift, y + shift)));
      c.stroke();
    }
  };

  // Alto do carro: o bico à esquerda e o eixo no meio; `at` leva o z do carro para a tela.
  const at = (z: number) => z + LENGTH / 2, axis = TOP / 2;
  c.save();
  c.beginPath(); c.rect(0, 0, LENGTH, TOP); c.clip();
  for (const side of [1, -1]) {
    c.fillStyle = team.light;
    for (const [from, to] of [[0.065, 0.17], [0.2, 0.232]]) c.fillRect(0, axis + (side > 0 ? from : -to), LENGTH, to - from);
    // Capô e tampa traseira.
    seam([[at(-2.02), axis], [at(-1.95), axis + side * 0.5], [at(-0.98), axis + side * 0.6], [at(-0.86), axis + side * 0.5]]);
    seam([[at(1.45), axis], [at(1.45), axis + side * 0.5], [at(1.62), axis + side * 0.62], [at(2.3), axis + side * 0.62]]);
    for (const [z, x] of [[-1.84, 0.4], [-0.98, 0.5], [1.55, 0.44]]) {
      for (const [r, colour] of [[0.022, '#0a0b0d'], [0.012, '#c9ced4']] as const) {
        c.fillStyle = colour;
        c.beginPath(); c.arc(at(z), axis + side * x, r, 0, Math.PI * 2); c.fill();
      }
    }
  }
  // O número do capô é lido por quem está na frente do carro; a placa, por quem está atrás.
  roundel(c, at(-1.3), axis, 0.2, team, Math.PI / 2);
  plate(c, 'PYXOR', at(2.02), axis, 0.42, 0.13, '#0d0e12', '#ffffff', -Math.PI / 2);
  c.restore();

  // Laterais, cada uma como a vê quem está ao lado do carro.
  for (const [floor, front] of [[TOP + SIDE, -1], [HEIGHT, 1]] as const) {
    c.save();
    c.beginPath(); c.rect(0, floor - SIDE, LENGTH, SIDE); c.clip();
    c.translate(LENGTH / 2, floor);
    const place = (z: number, y: number): [number, number] => [-z * front, -y];
    // Parte de baixo escura, que sobe da roda da frente até a entrada de ar e acentua a cintura.
    const sweep = () => {
      c.beginPath();
      c.moveTo(...place(-1.1, 0.52));
      c.bezierCurveTo(...place(-0.75, 0.42), ...place(-0.35, 0.33), ...place(0.05, 0.335));
      c.bezierCurveTo(...place(0.3, 0.34), ...place(0.42, 0.46), ...place(0.5, 0.75));
    };
    sweep();
    c.lineTo(...place(1.02, 0.75)); c.lineTo(...place(1.02, 0)); c.lineTo(...place(-1.1, 0)); c.closePath();
    c.fillStyle = '#0d0f13'; c.fill();
    c.strokeStyle = team.accent; c.lineWidth = 0.014; sweep(); c.stroke();
    seam([place(-0.5, 0.8), place(-0.53, 0.5), place(-0.46, 0.27), place(0.3, 0.29), place(0.36, 0.45), place(0.32, 0.8)]);
    c.fillStyle = '#0a0b0d';
    const [handle, height] = place(0.2, 0.735);
    c.beginPath(); c.roundRect(handle - 0.07, height - 0.013, 0.14, 0.026, 0.012); c.fill();
    roundel(c, ...place(-0.08, 0.56), 0.16, team);
    plate(c, 'VELKARO', ...place(-0.08, 0.292), 0.42, 0.072, '#f3f4f6', team.dark);
    plate(c, team.sponsors?.[1] ?? 'NIMBRA OIL', ...place(-0.71, 0.62), 0.27, 0.068, '#c41e2a', '#ffffff');
    plate(c, team.sponsors?.[2] ?? 'ORZUN', ...place(1.80, 0.665), 0.2, 0.058, '#f4bd1f', '#101114');
    c.restore();
  }
  return toTexture(canvas, anisotropy);
}

/** Vidros escuros, com a faixa da equipe no alto do para-brisa. */
export function createVelkaroGlass(anisotropy: number, team: Team) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 552;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#0c1015'; c.fillRect(0, 0, 1024, 552);
  // Em metros, a traseira à esquerda.
  c.scale(1024 / 2.6, 1024 / 2.6);
  const from = 1.6;
  c.fillStyle = team.dark; c.fillRect(from, 0.25, 0.27, 0.9);
  c.fillStyle = team.accent; c.fillRect(from + 0.27, 0.25, 0.014, 0.9);
  write(c, team.sponsors?.[0] ?? 'VELKARO', from + 0.175, 0.7, 0.115, team.light, { turn: -Math.PI / 2 });
  return toTexture(canvas, anisotropy);
}
