import * as THREE from 'three';
import { formatLapTime } from '../racing/LapTimer';

export interface CockpitReadout {
  /** Ausentes no carro sem motor simulado. */
  rpm?: number;
  gear?: number;
  /** Giro em que a última luz acende. */
  redline: number;
  lapMs: number;
}

const WIDTH = 320, HEIGHT = 176;
const LIGHTS = 12;
/** Intervalo entre desenhos: trocar a textura a cada quadro pesaria à toa. */
const REFRESH_SECONDS = 1 / 15;

/** Painel digital: luzes de troca, marcha, velocidade, giro e tempo da volta. */
export class CockpitDisplay {
  readonly texture: THREE.CanvasTexture;
  private readonly context: CanvasRenderingContext2D;
  private waiting = 0;
  private shown = '';

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH; canvas.height = HEIGHT;
    this.context = canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
  }

  update(delta: number, speedKmh: number, { rpm, gear, redline, lapMs }: CockpitReadout) {
    this.waiting -= delta;
    if (this.waiting > 0 && this.shown) return;
    this.waiting = REFRESH_SECONDS;
    const revs = rpm === undefined ? 0 : Math.min(1, rpm / redline);
    // As luzes acendem dos 70% ao limite de giro.
    const lit = Math.round(Math.max(0, (revs - 0.7) / 0.27) * LIGHTS);
    const values = [
      gear === undefined ? '' : gear < 0 ? 'R' : String(gear),
      String(Math.round(Math.abs(speedKmh))),
      rpm === undefined ? '' : String(Math.round(rpm / 50) * 50),
      formatLapTime(lapMs).slice(0, -2),
      Math.min(LIGHTS, lit),
    ] as const;
    const key = values.join('|');
    if (key === this.shown) return;
    this.shown = key;
    this.draw(...values, revs);
    this.texture.needsUpdate = true;
  }

  private draw(gear: string, speed: string, rpm: string, lap: string, lit: number, revs: number) {
    const c = this.context;
    c.fillStyle = '#04060a'; c.fillRect(0, 0, WIDTH, HEIGHT);
    for (let i = 0; i < LIGHTS; i++) {
      const colour = i < 5 ? '#35e06a' : i < 9 ? '#ffc21a' : '#ff3326';
      c.fillStyle = i < lit ? colour : '#1b2029';
      c.beginPath(); c.arc(20 + (i * (WIDTH - 40)) / (LIGHTS - 1), 16, 9, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = '#1b2029'; c.fillRect(12, 34, WIDTH - 24, 12);
    c.fillStyle = revs > 0.93 ? '#ff3326' : '#3fb4ff'; c.fillRect(12, 34, (WIDTH - 24) * revs, 12);
    const text = (value: string, x: number, y: number, size: number, colour: string) => {
      c.fillStyle = colour;
      c.font = `800 ${size}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
      c.fillText(value, x, y);
    };
    c.textAlign = 'center'; c.textBaseline = 'middle';
    text(gear, WIDTH / 2, 102, 88, '#ffffff');
    text(speed, 58, 92, 46, '#ffffff');
    text('KM/H', 58, 122, 15, '#8fa1b8');
    text(rpm, WIDTH - 58, 92, rpm.length > 4 ? 34 : 38, '#ffffff');
    if (rpm) text('RPM', WIDTH - 58, 122, 15, '#8fa1b8');
    c.fillStyle = '#10151d'; c.fillRect(12, 146, WIDTH - 24, 24);
    text(lap, WIDTH / 2, 159, 20, '#ffb320');
  }

  dispose() {
    this.texture.dispose();
  }
}
