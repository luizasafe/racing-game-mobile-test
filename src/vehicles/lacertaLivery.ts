import * as THREE from 'three';
import { CAR_COLOURS } from './carColours';
import type { Team } from './gt3Livery';

// Pintura do Lacerta: uma cor só, com as frestas das portas, do capô e da tampa do motor.

/** Tela em metros: o alto do carro em cima e as duas laterais embaixo. */
const LENGTH = 4.8, SIDE = 1.2, TOP = 2, HEIGHT = TOP + SIDE * 2;
const WIDTH_PX = 2048;
const FONT = '-apple-system, "Helvetica Neue", Arial, sans-serif';

const ACID = { ...CAR_COLOURS.verde.team, base: '#86c814', accent: '#86c814' };
const acid = new Map<string, Team>([[ACID.number, ACID]]);
/** No Lacerta, o verde do jogo é o verde-ácido do desenho original. */
export function lacertaTeam(team: Team): Team {
  if (team.base !== CAR_COLOURS.verde.team.base) return team;
  let own = acid.get(team.number);
  if (!own) acid.set(team.number, own = { ...ACID, number: team.number, custom: true });
  return own;
}

function toTexture(canvas: HTMLCanvasElement, anisotropy: number) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

type Point = [number, number];

/** Número de corrida num círculo branco. */
function number(c: CanvasRenderingContext2D, x: number, y: number, radius: number, value: string) {
  c.save();
  c.translate(x, y);
  c.fillStyle = '#f3f4f6';
  c.beginPath(); c.arc(0, 0, radius, 0, Math.PI * 2); c.fill();
  c.scale(0.01, 0.01);
  c.fillStyle = '#101214';
  c.font = `italic 900 ${radius * 125}px ${FONT}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(value, 0, radius * 8);
  c.restore();
}

export function createLacertaLivery(anisotropy: number, team: Team, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH_PX * scale; canvas.height = Math.round((canvas.width * HEIGHT) / LENGTH);
  const c = canvas.getContext('2d')!;
  c.fillStyle = team.base; c.fillRect(0, 0, canvas.width, canvas.height);
  c.scale(canvas.width / LENGTH, canvas.width / LENGTH);
  c.lineJoin = 'round';
  const seam = (points: Point[]) => {
    for (const [colour, width, shift] of [['rgba(255,255,255,.22)', 0.005, 0.006], ['rgba(5,6,9,.85)', 0.008, 0]] as const) {
      c.strokeStyle = colour; c.lineWidth = width;
      c.beginPath();
      points.forEach(([x, y], i) => (i ? c.lineTo(x + shift, y + shift) : c.moveTo(x + shift, y + shift)));
      c.stroke();
    }
  };
  const pin = ([x, y]: Point, radius: number) => {
    for (const [r, colour] of [[radius, '#0a0b0d'], [radius * 0.5, '#c9ced4']] as const) {
      c.fillStyle = colour;
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
  };

  // Alto do carro: o bico à esquerda e o eixo no meio.
  c.save();
  c.beginPath(); c.rect(0, 0, LENGTH, TOP); c.clip();
  const top = (z: number, x: number): Point => [z + LENGTH / 2, TOP / 2 + x];
  for (const side of [1, -1]) {
    seam([top(-2.0, 0), top(-1.96, side * 0.3), top(-1.72, side * 0.56), top(-1.1, side * 0.68)]);
    seam([top(1.02, side * 0.46), top(1.06, side * 0.66), top(1.9, side * 0.62), top(1.94, 0)]);
    for (const [z, x] of [[-1.82, 0.34], [1.84, 0.5]]) pin(top(z, side * x), 0.02);
  }
  // Emblema no bico, lido por quem está na frente do carro.
  c.fillStyle = '#101214';
  c.beginPath();
  for (const [z, x] of [[-2.03, 0], [-1.91, 0.045], [-1.92, 0.018], [-1.98, 0], [-1.92, -0.018], [-1.91, -0.045]]) c.lineTo(...top(z, x));
  c.closePath(); c.fill();
  c.restore();

  // Laterais, cada uma como a vê quem está ao lado do carro.
  for (const [floor, front] of [[TOP + SIDE, -1], [HEIGHT, 1]] as const) {
    c.save();
    c.beginPath(); c.rect(0, floor - SIDE, LENGTH, SIDE); c.clip();
    c.translate(LENGTH / 2, floor);
    const place = (z: number, y: number): Point => [-z * front, -y];
    seam([place(-0.74, 0.86), place(-0.78, 0.66), place(-0.66, 0.4)]);
    seam([place(0.5, 0.9), place(0.42, 0.72), place(0.2, 0.52), place(0.12, 0.34)]);
    c.fillStyle = '#0a0b0d';
    const [handle, height] = place(0.2, 0.735);
    c.beginPath(); c.roundRect(handle - 0.07, height - 0.011, 0.14, 0.022, 0.01); c.fill();
    pin(place(1.72, 0.7), 0.026);
    // O desenho original não tem número: ele só aparece quando o jogador escolhe um.
    if (team.custom) number(c, ...place(-0.3, 0.57), 0.16, team.number);
    c.restore();
  }
  return toTexture(canvas, anisotropy);
}

/** Vidros escuros, com a gaiola e os bancos insinuados e o nome no alto do para-brisa. */
export function createLacertaGlass(anisotropy: number, team: Team) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 1104;
  const c = canvas.getContext('2d')!;
  // Em metros: o bico à esquerda e o eixo do carro no meio.
  c.scale(1024 / 2.6, 1104 / 2.8);
  c.translate(1.3, 1.4);
  const depth = c.createLinearGradient(-1.2, 0, 0.9, 0);
  depth.addColorStop(0, '#0b0e12'); depth.addColorStop(0.35, '#1a2027'); depth.addColorStop(1, '#0b0e12');
  c.fillStyle = depth; c.fillRect(-1.3, -1.4, 2.6, 2.8);
  c.lineCap = 'round';
  for (const side of [1, -1]) {
    // Tubos da gaiola e encostos, vistos pelo para-brisa.
    c.strokeStyle = '#38414c'; c.lineWidth = 0.026;
    c.beginPath(); c.moveTo(-0.92, side * 0.52); c.lineTo(-0.42, side * 0.4); c.stroke();
    c.fillStyle = '#07090b';
    c.beginPath(); c.roundRect(-0.62, side * 0.27 - 0.13, 0.2, 0.26, 0.06); c.fill();
    // Janela lateral: coluna e encosto.
    c.strokeStyle = '#2f3740';
    c.beginPath(); c.moveTo(0.02, side * 1.4); c.lineTo(0.12, side * 1.28); c.stroke();
    c.fillStyle = '#050608'; c.fillRect(0.3, side > 0 ? 1.2 : -1.4, 0.03, 0.2);
  }
  // Painel, ao pé do vidro, e limpador.
  c.fillStyle = '#07080a'; c.fillRect(-1.3, -0.75, 0.2, 1.5);
  c.strokeStyle = '#030304'; c.lineWidth = 0.014;
  c.beginPath(); c.moveTo(-1.08, -0.05); c.lineTo(-1.0, 0.45); c.stroke();
  // Faixa e nome, lidos por quem está na frente do carro.
  c.fillStyle = team.dark; c.fillRect(-0.52, -0.62, 0.3, 1.24);
  c.translate(-0.43, 0); c.rotate(Math.PI / 2); c.scale(0.01, 0.01);
  c.fillStyle = '#f4f6f8';
  c.font = `italic 900 13px ${FONT}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(team.sponsors?.[0] ?? 'VELKARO', 0, 0, 84);
  return toTexture(canvas, anisotropy);
}
