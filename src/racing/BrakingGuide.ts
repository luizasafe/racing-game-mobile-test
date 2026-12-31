import { switchWords } from '../ui/switchWords';
import { NOT_IN_MIRRORS } from '../graphics/layers';
import * as THREE from 'three';
import type { CarModel } from '../physics/carSpecs';
import type { Track } from '../tracks/Track';
import { buildRacingLine, type CarLimits, type RacingLine } from './racingLine';

// Linha de frenagem, como nos jogos de corrida: mostra o traçado no asfalto e
// muda de cor conforme a velocidade do carro. Verde: pode acelerar. Amarelo:
// perto do limite. Vermelho: rápido demais para o que vem, freie.

const STORAGE_KEY = 'racing-lab-braking-line';
const AHEAD_METERS = 170;
const BEHIND_METERS = 4;
const HALF_WIDTH = 0.6;
const ARROW_METERS = 3;
const HEIGHT = 0.06;
/** As cores mudam este tanto antes do ponto exato: é o tempo de reagir e pisar no freio. */
const REACTION_SECONDS = 0.5;

const GREEN = new THREE.Color(0x35e06a);
const YELLOW = new THREE.Color(0xffd21f);
const RED = new THREE.Color(0xff2a1f);

/** Seta apontando no sentido da pista. */
function arrowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 64;
  const context = canvas.getContext('2d')!;
  // Faixa de fundo: de longe as setas se misturam, e a linha continua visível.
  context.fillStyle = 'rgba(255, 255, 255, 0.4)';
  context.fillRect(8, 0, 48, 64);
  context.fillStyle = '#ffffff';
  context.beginPath();
  context.moveTo(4, 40); context.lineTo(32, 14); context.lineTo(60, 40);
  context.lineTo(60, 58); context.lineTo(32, 34); context.lineTo(4, 58);
  context.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

export class BrakingGuide {
  /** Botão liga/desliga para o menu de opções. A escolha fica salva no aparelho. */
  readonly toggleButton: HTMLButtonElement;

  /** Traçado e velocidades, também usados pelas ajudas de pilotagem. */
  readonly line: RacingLine;
  /** Para o jogador: as velocidades do carro com o acerto dele. A de cima é a do carro padrão, dos rivais. */
  readonly playerLine: RacingLine;
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly colors: THREE.BufferAttribute;
  private readonly ahead: number;
  private readonly behind: number;
  private readonly spacing: number;
  private readonly color = new THREE.Color();
  private nearest = -1;
  private enabled = true;

  constructor(scene: THREE.Scene, track: Track, limits: (car: CarModel, grip: number) => CarLimits) {
    this.line = buildRacingLine(track.nodes, limits);
    this.playerLine = this.line.twin();
    const { points } = this.line, count = points.length;
    this.ahead = Math.round(AHEAD_METERS / track.spacing);
    this.behind = Math.round(BEHIND_METERS / track.spacing);
    this.spacing = track.spacing;

    // A volta inteira mais um pedaço repetido, para a janela visível cruzar a chegada.
    const total = count + this.ahead + 1;
    const positions = new Float32Array(total * 6), uvs = new Float32Array(total * 4);
    const indices: number[] = [];
    let distance = 0;
    for (let i = 0; i < total; i++) {
      const point = points[i % count], before = points[(i - 1 + count) % count], after = points[(i + 1) % count];
      const tx = after.x - before.x, tz = after.z - before.z, length = Math.hypot(tx, tz) || 1;
      const sideX = tz / length * HALF_WIDTH, sideZ = -tx / length * HALF_WIDTH;
      if (i > 0) distance += Math.hypot(point.x - before.x, point.z - before.z);
      const tilt = track.nodes[i % count].bank * HALF_WIDTH;
      positions.set([point.x + sideX, point.y + tilt + HEIGHT, point.z + sideZ, point.x - sideX, point.y - tilt + HEIGHT, point.z - sideZ], i * 6);
      uvs.set([0, distance / ARROW_METERS, 1, distance / ARROW_METERS], i * 4);
      if (i < total - 1) { const n = i * 2; indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.colors = new THREE.BufferAttribute(new Float32Array(total * 8), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('color', this.colors);
    geometry.setIndex(indices);
    geometry.setDrawRange(0, 0);

    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      map: arrowTexture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
    }));
    // Os limites da malha cobrem a pista toda; o que se desenha é só a janela à frente.
    this.mesh.frustumCulled = false;
    // Desenhada depois do emborrachado do asfalto, que também é transparente.
    this.mesh.renderOrder = 1;
    this.mesh.layers.set(NOT_IN_MIRRORS);
    scene.add(this.mesh);

    this.toggleButton = document.createElement('button');
    this.toggleButton.type = 'button';
    this.toggleButton.addEventListener('click', () => this.setEnabled(!this.enabled));
    let stored: string | null = null;
    try { stored = localStorage.getItem(STORAGE_KEY); } catch { /* armazenamento bloqueado */ }
    this.apply(stored !== 'off');
  }

  private setEnabled(enabled: boolean) {
    this.apply(enabled);
    try { localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off'); } catch { /* sem salvar */ }
  }

  private apply(enabled: boolean) {
    this.enabled = enabled;
    this.mesh.visible = enabled;
    switchWords(this.toggleButton, ['LIGADA', 'DESLIGADA'], enabled);
    this.toggleButton.setAttribute('aria-pressed', String(enabled));
  }

  private findNearest(position: { x: number; z: number }) {
    const { points } = this.playerLine, count = points.length;
    let best = -1, bestDistance = Infinity;
    const test = (i: number) => {
      const d = (points[i].x - position.x) ** 2 + (points[i].z - position.z) ** 2;
      if (d < bestDistance) { bestDistance = d; best = i; }
    };
    if (this.nearest >= 0) for (let k = -30; k <= 30; k++) test((this.nearest + k + count) % count);
    // Depois de reiniciar (ou na primeira vez), procura na volta inteira.
    if (bestDistance > 30 * 30) for (let i = 0; i < count; i++) test(i);
    return best;
  }

  update(position: { x: number; z: number }, speedKmh: number) {
    if (!this.enabled) return;
    const count = this.playerLine.points.length, straight = this.playerLine.car.limits.topSpeed * 0.999;
    this.nearest = this.findNearest(position);
    const start = (this.nearest - this.behind + count) % count;
    const length = this.behind + this.ahead;
    const speed = Math.max(0, speedKmh / 3.6);
    const array = this.colors.array as Float32Array;
    // Quanto o carro anda enquanto o piloto reage.
    const lead = Math.round(speed * REACTION_SECONDS / this.spacing);
    for (let k = 0; k <= length; k++) {
      const i = start + k;
      // Folga em m/s entre a velocidade atual e o máximo naquele ponto.
      let limit = this.playerLine.maxSpeed[i % count];
      for (let j = 1; j <= lead; j++) limit = Math.min(limit, this.playerLine.maxSpeed[(i + j) % count]);
      const spare = limit >= straight ? Infinity : limit - speed;
      if (spare >= 6) this.color.copy(GREEN);
      else if (spare >= 1.5) this.color.lerpColors(YELLOW, GREEN, (spare - 1.5) / 4.5);
      else this.color.lerpColors(RED, YELLOW, Math.max(0, (spare + 1.5) / 3));
      // Surge perto do carro e some ao longe.
      const fade = Math.min(1, k / (this.behind * 2 + 1), (length - k) / (length * 0.35));
      const alpha = 0.95 * Math.max(0, fade);
      for (const vertex of [i * 2, i * 2 + 1]) {
        array[vertex * 4] = this.color.r;
        array[vertex * 4 + 1] = this.color.g;
        array[vertex * 4 + 2] = this.color.b;
        array[vertex * 4 + 3] = alpha;
      }
    }
    this.colors.clearUpdateRanges();
    this.colors.addUpdateRange(start * 8, Math.min((length + 1) * 8, array.length - start * 8));
    this.colors.needsUpdate = true;
    this.mesh.geometry.setDrawRange(start * 6, length * 6);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}
