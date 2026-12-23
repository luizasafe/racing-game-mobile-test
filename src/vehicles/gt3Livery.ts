import * as THREE from 'three';

/** Área do carro coberta pela pintura, em metros: comprimento e contorno. */
const LENGTH = 4.6, GIRTH = 3.4;
const WIDTH_PX = 2048, HEIGHT_PX = 1536;

/** Cores da equipe fictícia do jogo. */
export const TEAM = { base: '#e4520f', dark: '#14171c', light: '#f3f1ea', accent: '#ffb320', number: '27' };
export type Team = typeof TEAM;
/** O adversário: as mesmas faixas em azul, com o número espelhado. */
export const RIVAL_TEAM: Team = { base: '#1457d6', dark: '#11151d', light: '#f1f4f8', accent: '#37e0d0', number: '72' };

export function liveryUv(z: number, arc: number): [number, number] {
  return [z / LENGTH + 0.5, 0.5 + arc / GIRTH];
}

/** Desenha faixas, número, recortes das portas e saídas de ar da carroceria. */
export function createLiveryTexture(anisotropy: number, team = TEAM, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH_PX * scale; canvas.height = HEIGHT_PX * scale;
  const c = canvas.getContext('2d')!;
  const sx = canvas.width / LENGTH, sy = canvas.height / GIRTH;
  c.fillStyle = team.base; c.fillRect(0, 0, canvas.width, canvas.height);
  // A partir daqui, 1 unidade = 1 metro: x acompanha o carro e y sai do eixo.
  c.setTransform(sx, 0, 0, sy, canvas.width / 2, canvas.height / 2);

  const polygon = (color: string, points: Array<[number, number]>) => {
    c.fillStyle = color;
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath(); c.fill();
  };
  const text = (value: string, x: number, y: number, size: number, color: string, weight = 900) => {
    c.save();
    c.translate(x, y); c.scale(0.01, 0.01);
    c.fillStyle = color;
    c.font = `italic ${weight} ${size * 100}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(value, 0, 0);
    c.restore();
  };

  // Cada lado é desenhado como visto por quem está ao lado do carro.
  for (const turn of [0, Math.PI]) {
    c.save();
    c.rotate(turn);
    const front = turn ? 1 : -1;
    const along = (points: Array<[number, number]>) =>
      points.map(([x, y]): [number, number] => [x * -front, y]);
    // Faixa central dupla, do bico à traseira.
    polygon(team.dark, along([[-2.3, 0], [-2.3, 0.2], [2.3, 0.34], [2.3, 0]]));
    polygon(team.accent, along([[-2.3, 0.23], [-2.3, 0.27], [2.3, 0.43], [2.3, 0.37]]));
    // Flecha escura que sobe pela lateral até a traseira.
    polygon(team.dark, along([[-0.95, 1.7], [0.35, 1.05], [2.3, 0.86], [2.3, 1.7]]));
    polygon(team.light, along([[-1.05, 1.7], [0.3, 1.02], [2.3, 0.82], [2.3, 0.86], [0.35, 1.05], [-0.95, 1.7]]));
    // Recortes: capô, porta e tampa traseira.
    c.strokeStyle = 'rgba(8,9,12,.75)'; c.lineWidth = 0.009;
    const line = (points: Array<[number, number]>) => {
      c.beginPath();
      along(points).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.stroke();
    };
    line([[-1.98, 0], [-1.98, 0.5], [-1.75, 0.66], [-1.02, 0.7], [-1.02, 0]]);
    line([[-0.72, 0.78], [-0.78, 1.2], [-0.66, 1.58], [0.52, 1.58], [0.62, 1.2], [0.5, 0.78]]);
    line([[1.62, 0], [1.62, 0.74], [2.2, 0.74]]);
    // Saídas de ar do capô e do para-lama.
    for (let i = 0; i < 4; i++) {
      const x = -1.62 + i * 0.1;
      polygon('#07080a', along([[x, 0.3], [x + 0.055, 0.3], [x + 0.085, 0.56], [x + 0.03, 0.56]]));
    }
    for (let i = 0; i < 5; i++) {
      const x = -1.55 + i * 0.09;
      polygon('#07080a', along([[x, 0.8], [x + 0.045, 0.8], [x + 0.045, 0.96], [x, 0.96]]));
    }
    // Número na porta e nomes fictícios.
    c.fillStyle = c.strokeStyle = team.light;
    c.lineWidth = 0.08; c.lineJoin = 'round';
    c.beginPath(); c.rect(-0.12 * -front - 0.23, 0.97, 0.46, 0.32); c.fill(); c.stroke();
    text(team.number, -0.12 * -front, 1.14, 0.38, team.dark);
    text('RACING LAB', 1.78 * -front, 0.66, 0.1, team.light);
    text('APEX', -1.35 * -front, 1.08, 0.12, team.light);
    text('INTERLAB', 0.28 * -front, 1.47, 0.12, team.light, 800);
    c.restore();
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}
