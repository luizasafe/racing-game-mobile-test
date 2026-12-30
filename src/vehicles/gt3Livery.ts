import * as THREE from 'three';
import { CAR_COLOURS } from './carColours';
import { CABIN_SHIFT } from './carShape';

/** Área do carro coberta pela pintura, em metros: comprimento e contorno. */
const LENGTH = 4.6, GIRTH = 3.4;
const WIDTH_PX = 2048, HEIGHT_PX = 1536;

/** Cores da equipe fictícia do jogo. */
export interface Team { base: string; dark: string; light: string; accent: string; number: string; /** Número escolhido pelo jogador. */ custom?: boolean; /** Patrocinadores fictícios da equipe do campeonato. */ sponsors?: readonly [string, string, string] }
export const TEAM: Team = CAR_COLOURS.laranja.team;

export function liveryUv(z: number, arc: number): [number, number] {
  return [z / LENGTH + 0.5, 0.5 + arc / GIRTH];
}

type Point = [number, number];

/** Tela com 1 unidade = 1 metro: x acompanha o carro (para trás é +) e y sai do eixo. */
function bodyCanvas(scale: number, background: string) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH_PX * scale; canvas.height = HEIGHT_PX * scale;
  const c = canvas.getContext('2d')!;
  c.fillStyle = background; c.fillRect(0, 0, canvas.width, canvas.height);
  c.setTransform(canvas.width / LENGTH, 0, 0, canvas.height / GIRTH, canvas.width / 2, canvas.height / 2);
  const polygon = (color: string, points: Point[]) => {
    c.fillStyle = color;
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath(); c.fill();
  };
  const line = (color: string, width: number, points: Point[]) => {
    c.strokeStyle = color; c.lineWidth = width; c.lineJoin = 'round';
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  };
  const text = (value: string, x: number, y: number, size: number, color: string, turn = 0) => {
    c.save();
    c.translate(x, y); c.rotate(turn); c.scale(0.01, 0.01);
    c.fillStyle = color;
    c.font = `italic 900 ${size * 100}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(value, 0, 0);
    c.restore();
  };
  return { canvas, c, polygon, line, text };
}

function toTexture(canvas: HTMLCanvasElement, anisotropy: number) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/** Lido por quem está na frente do carro. */
const FROM_FRONT = Math.PI / 2;

/** Pintura: faixas, número, patrocinadores fictícios, recortes das peças e parafusos. */
export function createLiveryTexture(anisotropy: number, team = TEAM, scale = 1) {
  const { canvas, c, polygon, line, text } = bodyCanvas(scale, team.base);
  // Cada lado é desenhado como visto por quem está ao lado do carro.
  for (const turn of [0, Math.PI]) {
    c.save();
    c.rotate(turn);
    const front = turn ? 1 : -1;
    const along = (points: Point[]) => points.map(([x, y]): Point => [x * -front, y]);
    // Faixa central do bico à traseira, que abre em direção ao para-brisa.
    polygon(team.dark, along([[-2.4, 0], [-2.4, 0.16], [-0.8, 0.3], [2.4, 0.34], [2.4, 0]]));
    polygon(team.accent, along([[-2.4, 0.185], [-2.4, 0.215], [-0.8, 0.365], [2.4, 0.405], [2.4, 0.365], [-0.8, 0.325]]));
    // Bloco escuro que sobe da soleira até a traseira, com dois filetes.
    polygon(team.dark, along([[-1.0, 1.8], [-0.1, 1.42], [0.75, 1.2], [1.05, 0.92], [2.4, 0.8], [2.4, 1.8]]));
    line(team.light, 0.032, along([[-1.05, 1.8], [-0.12, 1.4], [0.73, 1.18], [1.03, 0.9], [2.4, 0.78]]));
    line(team.accent, 0.014, along([[-1.16, 1.8], [-0.15, 1.362], [0.7, 1.142], [1.0, 0.862], [2.4, 0.742]]));

    // Recortes: capô, para-lama, porta e tampa traseira; uma linha clara ao lado dá relevo.
    const seams: Point[][] = [
      [[-2.02, 0], [-2.02, 0.44], [-1.75, 0.58], [-0.78, 0.64], [-0.78, 0.4]],
      [[-0.72, 0.8], [-0.74, 1.6]],
      [[-0.46, 0.8], [-0.5, 1.2], [-0.42, 1.56], [0.62, 1.56], [0.76, 1.25], [0.68, 0.8]],
      [[1.72, 0], [1.72, 0.66], [2.3, 0.7]],
    ];
    for (const seam of seams) {
      line('rgba(255,255,255,.22)', 0.006, along(seam.map(([x, y]): Point => [x + 0.007, y + 0.007])));
      line('rgba(6,7,9,.85)', 0.009, along(seam));
    }
    // Travas do capô, parafusos dos para-lamas e bocal de combustível.
    const dot = (x: number, y: number, radius: number, color: string) => {
      c.fillStyle = color;
      c.beginPath(); c.arc(x * -front, y, radius, 0, Math.PI * 2); c.fill();
    };
    for (const [x, y] of [[-1.94, 0.36], [-0.86, 0.56]]) { dot(x, y, 0.026, '#0a0b0d'); dot(x, y, 0.014, '#c9ced4'); }
    for (let i = 0; i < 7; i++) dot(0.98 + i * 0.13, 0.86, 0.007, 'rgba(6,7,9,.7)');
    dot(1.6, 0.6, 0.055, '#0a0b0d'); dot(1.6, 0.6, 0.044, '#a9aeb5'); dot(1.6, 0.6, 0.016, '#0a0b0d');
    // Maçaneta e chave geral.
    polygon('#0a0b0d', along([[0.5, 0.95], [0.64, 0.95], [0.63, 0.985], [0.51, 0.985]]));
    polygon('#1d5fd0', along([[-0.62, 0.9], [-0.56, 0.9], [-0.59, 0.95]]));

    // Número na porta e nomes fictícios.
    const door = 0.06;
    c.fillStyle = c.strokeStyle = team.light;
    c.lineWidth = 0.05; c.lineJoin = 'round';
    c.beginPath(); c.rect(door * -front - 0.24, 1.0, 0.48, 0.3); c.fill(); c.stroke();
    text(team.number, door * -front, 1.16, 0.36, team.dark);
    const [main, second, third] = team.sponsors ?? ['INTERLAB', 'RACING LAB', 'APEX'];
    text(main, 0.32 * -front, 1.49, 0.12, team.light);
    text(second, 1.74 * -front, 0.9, 0.075, team.light);
    text(third, -1.99 * -front, 1.04, 0.1, team.light);
    c.restore();
  }
  // Número no capô.
  text(team.number, -1.72, 0, 0.27, team.light, FROM_FRONT);
  return toTexture(canvas, anisotropy);
}

/** Vidros escuros: moldura preta, faixa da equipe no para-brisa e a gaiola atrás. */
export function createGlassTexture(anisotropy: number, team = TEAM, scale = 1) {
  const { canvas, c, polygon, line, text } = bodyCanvas(scale / 2, '#11161c');
  const z = (local: number) => local + CABIN_SHIFT;
  // O interior clareia um pouco perto do painel e escurece no teto.
  const depth = c.createLinearGradient(z(-0.9), 0, z(0), 0);
  depth.addColorStop(0, '#1d242c'); depth.addColorStop(1, '#0a0d11');
  c.fillStyle = depth; c.fillRect(z(-1.1), -1.2, 1.1, 2.4);
  for (const side of [1, -1]) {
    // Gaiola vista através dos vidros.
    line('#343c46', 0.028, [[z(-0.72), side * 0.42], [z(-0.12), side * 0.36]]);
    line('#2c333c', 0.026, [[z(0.8), side * 0.12], [z(1.6), side * 0.3]]);
    line('#343c46', 0.026, [[z(-0.1), side * 0.62], [z(0.2), side * 1.0]]);
    line('#2c333c', 0.022, [[z(0.36), side * 0.62], [z(0.75), side * 0.98]]);
    // Coluna do meio e molduras.
    polygon('#050608', [[z(0.24), side * 0.5], [z(0.31), side * 0.5], [z(0.34), side * 1.1], [z(0.25), side * 1.1]]);
  }
  line('#343c46', 0.03, [[z(0.86), -0.4], [z(0.86), 0.4]]);
  c.fillStyle = '#050608';
  c.fillRect(z(-1.1), -0.7, 0.13, 1.4); c.fillRect(z(1.52), -0.7, 0.2, 1.4); c.fillRect(z(0.76), -0.7, 0.05, 1.4);
  // Faixa no alto do para-brisa.
  c.fillStyle = team.dark; c.fillRect(z(-0.34), -0.62, 0.24, 1.24);
  c.fillStyle = team.accent; c.fillRect(z(-0.355), -0.62, 0.018, 1.24);
  text(team.sponsors?.[0] ?? 'RACING LAB', z(-0.23), 0, 0.115, team.light, FROM_FRONT);
  return toTexture(canvas, anisotropy);
}

/** Tela de colmeia das entradas de ar; repete a cada 4,5 cm. */
export function createMeshTexture(anisotropy: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#2b2f35'; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#030405';
  for (const [x, y] of [[16, 16], [48, 48], [48, -16], [-16, 48], [16, 80], [80, 16]]) {
    c.beginPath();
    for (let i = 0; i < 6; i++) c.lineTo(x + Math.cos((i * Math.PI) / 3) * 15, y + Math.sin((i * Math.PI) / 3) * 13);
    c.fill();
  }
  const texture = toTexture(canvas, anisotropy);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1 / 0.045, 1 / 0.045);
  return texture;
}

/** Pneu: letras nos dois flancos e a banda um pouco mais clara, de borracha usada. */
export function createTyreTexture(anisotropy: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 288;
  const c = canvas.getContext('2d')!;
  // Nove trechos do perfil, de 32 px cada; o segundo e o penúltimo são os flancos.
  const row = canvas.height / 9;
  c.fillStyle = '#121316'; c.fillRect(0, 0, 1024, 288);
  c.fillStyle = '#1d1e21'; c.fillRect(0, row * 3.6, 1024, row * 1.8);
  c.font = `italic 900 ${row * 0.92}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const [y, turn] of [[row * 1.5, 0], [row * 7.5, Math.PI]]) for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(128 + i * 256, y); c.rotate(turn); c.scale(1.05, 1);
    c.fillStyle = i % 2 ? '#d9dbde' : '#f2c21a';
    c.fillText(i % 2 ? 'INTERLAB' : 'APEX', 0, 0);
    c.restore();
  }
  return toTexture(canvas, anisotropy);
}
