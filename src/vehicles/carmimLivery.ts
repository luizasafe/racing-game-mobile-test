import * as THREE from 'three';
import { CAR_COLOURS } from './carColours';
import type { Team } from './gt3Livery';

// Pintura do Carmim: vermelho profundo com duas faixas prateadas do bico à traseira.

/** Tela em metros: o alto do carro em cima e as duas laterais embaixo. */
const LENGTH = 4.8, SIDE = 1.2, TOP = 2, HEIGHT = TOP + SIDE * 2;
const WIDTH_PX = 2048;
const FONT = '-apple-system, "Helvetica Neue", Arial, sans-serif';
const SILVER = '#b4b8bd';

const CARMINE = { ...CAR_COLOURS.vermelho.team, base: '#a80d17', accent: '#a80d17' };
const carmine = new Map<string, Team>([[CARMINE.number, CARMINE]]);
/** No Carmim, o vermelho do jogo é o carmim do desenho original. */
export function carmimTeam(team: Team): Team {
  if (team.base !== CAR_COLOURS.vermelho.team.base) return team;
  let own = carmine.get(team.number);
  if (!own) carmine.set(team.number, own = { ...CARMINE, number: team.number, custom: true });
  return own;
}

function toTexture(canvas: HTMLCanvasElement, anisotropy: number) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

type Point = [number, number];

export function createCarmimLivery(anisotropy: number, team: Team, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH_PX * scale; canvas.height = Math.round((canvas.width * HEIGHT) / LENGTH);
  const c = canvas.getContext('2d')!;
  c.fillStyle = team.base; c.fillRect(0, 0, canvas.width, canvas.height);
  c.scale(canvas.width / LENGTH, canvas.width / LENGTH);
  c.lineJoin = 'round';
  const seam = (points: Point[]) => {
    for (const [colour, width, shift] of [['rgba(255,255,255,.18)', 0.005, 0.005], ['rgba(5,6,9,.85)', 0.007, 0]] as const) {
      c.strokeStyle = colour; c.lineWidth = width;
      c.beginPath();
      points.forEach(([x, y], i) => (i ? c.lineTo(x + shift, y + shift) : c.moveTo(x + shift, y + shift)));
      c.stroke();
    }
  };

  // Alto do carro: o bico à esquerda e o eixo no meio.
  c.save();
  c.beginPath(); c.rect(0, 0, LENGTH, TOP); c.clip();
  c.fillStyle = SILVER;
  for (const side of [1, -1]) c.fillRect(0, TOP / 2 + side * 0.075 - 0.05, LENGTH, 0.1);
  const top = (z: number, x: number): Point => [z + LENGTH / 2, TOP / 2 + x];
  for (const side of [1, -1]) seam([top(-2.13, 0), top(-2.1, side * 0.3), top(-1.95, side * 0.42), top(-1.3, side * 0.5), top(-1.2, side * 0.44)]);
  // Emblema no bico, lido por quem está na frente do carro.
  c.fillStyle = '#17191c';
  c.beginPath();
  for (const [z, x] of [[-2.32, 0], [-2.24, 0.04], [-2.245, 0.016], [-2.29, 0], [-2.245, -0.016], [-2.24, -0.04]]) c.lineTo(...top(z, x));
  c.closePath(); c.fill();
  c.restore();

  // Laterais, cada uma como a vê quem está ao lado do carro.
  for (const [floor, front] of [[TOP + SIDE, -1], [HEIGHT, 1]] as const) {
    c.save();
    c.beginPath(); c.rect(0, floor - SIDE, LENGTH, SIDE); c.clip();
    c.translate(LENGTH / 2, floor);
    const place = (z: number, y: number): Point => [-z * front, -y];
    seam([place(-0.72, 0.83), place(-0.74, 0.68), place(-0.68, 0.45), place(-0.58, 0.29)]);
    seam([place(0.36, 0.87), place(0.38, 0.72), place(0.36, 0.5), place(0.28, 0.31)]);
    // O desenho original não tem número: ele só aparece quando o jogador escolhe um.
    if (team.custom) {
      c.translate(...place(-0.17, 0.56));
      c.fillStyle = '#f3f4f6';
      c.beginPath(); c.arc(0, 0, 0.15, 0, Math.PI * 2); c.fill();
      c.scale(0.01, 0.01);
      c.fillStyle = '#101214';
      c.font = `italic 900 19px ${FONT}`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(team.number, 0, 1.2);
    }
    c.restore();
  }
  return toTexture(canvas, anisotropy);
}

/** Vidros escuros, com bancos e gaiola insinuados, e as frestas da tampa do motor. */
export function createCarmimGlass(anisotropy: number, team: Team) {
  const canvas = document.createElement('canvas');
  canvas.width = 1200; canvas.height = 800;
  const c = canvas.getContext('2d')!;
  // Em metros: a frente à esquerda; em cima o alto do carro, com o eixo em 0,75; embaixo, a janela lateral.
  c.scale(400, 400);
  const z = (value: number) => value + 1.3;
  c.fillStyle = '#10141a'; c.fillRect(0, 0, 3, 2);
  c.save();
  c.translate(0, 0.75);
  const depth = c.createLinearGradient(z(-1.2), 0, z(-0.45), 0);
  depth.addColorStop(0, '#0a0d11'); depth.addColorStop(0.5, '#1d242c'); depth.addColorStop(1, '#0c0f13');
  c.fillStyle = depth; c.fillRect(0, -0.75, z(-0.3), 1.5);
  c.lineCap = 'round';
  for (const side of [1, -1]) {
    c.strokeStyle = '#36404a'; c.lineWidth = 0.022;
    c.beginPath(); c.moveTo(z(-0.95), side * 0.5); c.lineTo(z(-0.5), side * 0.36); c.stroke();
    c.fillStyle = '#06080a';
    c.beginPath(); c.roundRect(z(-0.68), side * 0.26 - 0.12, 0.17, 0.24, 0.05); c.fill();
  }
  // Limpador, ao pé do vidro.
  c.strokeStyle = '#020303'; c.lineWidth = 0.014;
  c.beginPath(); c.moveTo(z(-1.12), 0.02); c.lineTo(z(-0.98), 0.4); c.stroke();
  // Faixa e nome, lidos por quem está na frente do carro.
  c.fillStyle = team.dark; c.fillRect(z(-0.64), -0.75, 0.3, 1.5);
  c.save();
  c.translate(z(-0.575), 0); c.rotate(Math.PI / 2); c.scale(0.01, 0.01);
  c.fillStyle = '#f4f6f8';
  c.font = `italic 900 9.5px ${FONT}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(team.sponsors?.[0] ?? 'VELKARO', 0, 0, 62);
  c.restore();
  // Tampa do motor: três frestas largas.
  c.fillStyle = '#040506';
  for (const at of [0.95, 1.14, 1.33]) { c.beginPath(); c.roundRect(z(at), -0.27, 0.075, 0.54, 0.03); c.fill(); }
  c.fillStyle = '#2c343d';
  for (const at of [0.95, 1.14, 1.33]) c.fillRect(z(at) + 0.078, -0.26, 0.008, 0.52);
  c.restore();

  // Janela lateral: moldura, coluna e encosto do banco.
  const y = (value: number) => 1.5 + 1.12 - value;
  c.fillStyle = '#07090b'; c.fillRect(z(0.42), 1.5, 0.045, 0.5);
  c.beginPath(); c.roundRect(z(0.02), y(1.0), 0.2, 0.3, 0.05); c.fill();
  c.strokeStyle = '#2b333c'; c.lineWidth = 0.02;
  c.beginPath(); c.moveTo(z(-0.6), y(0.86)); c.lineTo(z(-0.1), y(1.07)); c.stroke();
  return toTexture(canvas, anisotropy);
}
