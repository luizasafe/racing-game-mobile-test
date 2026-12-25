import './DriveHud.css';
import type { Track } from '../tracks/Track';

// Painel de instrumentos (velocidade, giro e marcha) e mapa da pista.
// Dentro do carro o volante já tem painel, então aqui fica só a caixa pequena.

export interface MapDot { point: { x: number; z: number }; colour: string }

/** Acima desta fração do giro máximo, o arco fica vermelho: hora de trocar. */
const SHIFT_AT = 0.93;
/** O arco vai de 150° a 390°, aberto embaixo. */
const ARC_START = 150, ARC_SWEEP = 240, RADIUS = 50;

const onCircle = (degrees: number, radius: number) => {
  const angle = (degrees * Math.PI) / 180;
  return `${(60 + Math.cos(angle) * radius).toFixed(1)} ${(60 + Math.sin(angle) * radius).toFixed(1)}`;
};

export class DriveHud {
  private readonly cluster = document.createElement('div');
  private readonly map = document.createElement('div');
  private readonly speed: HTMLElement;
  private readonly gear: HTMLElement;
  private readonly rpm: HTMLElement;
  private readonly revs: SVGPathElement;
  private readonly me: SVGCircleElement;
  private readonly others: SVGCircleElement[];

  constructor(parent: HTMLElement, track: Track, private redline: number, hasEngine: boolean) {
    const arc = `M ${onCircle(ARC_START, RADIUS)} A ${RADIUS} ${RADIUS} 0 1 1 ${onCircle(ARC_START + ARC_SWEEP, RADIUS)}`;
    this.cluster.className = 'drive-cluster';
    this.cluster.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true">
        <path class="dial" d="${arc}"/>
        <path class="red-zone" d="${arc}" pathLength="100" stroke-dasharray="0 ${SHIFT_AT * 100} 100"/>
        <path class="revs" d="${arc}" pathLength="100" stroke-dasharray="0 100"/>
        <g class="marks"></g>
      </svg>
      <strong class="speed">0</strong><span class="unit">KM/H</span>
      <strong class="gear">N</strong><span class="rpm"></span>`;
    this.cluster.classList.toggle('no-engine', !hasEngine);
    this.speed = this.cluster.querySelector('.speed')!;
    this.gear = this.cluster.querySelector('.gear')!;
    this.rpm = this.cluster.querySelector('.rpm')!;
    this.revs = this.cluster.querySelector('.revs')!;

    this.setRedline(redline);

    const xs = track.nodes.map((node) => node.x), zs = track.nodes.map((node) => node.z);
    const left = Math.min(...xs), top = Math.min(...zs);
    const width = Math.max(...xs) - left, height = Math.max(...zs) - top;
    const unit = Math.max(width, height) / 100;
    const outline = track.nodes.filter((_, i) => i % 4 === 0).map((node) => `${node.x.toFixed(0)},${node.z.toFixed(0)}`).join(' ');
    this.map.className = 'track-map';
    this.map.innerHTML = `<svg viewBox="${left - 7 * unit} ${top - 7 * unit} ${width + 14 * unit} ${height + 14 * unit}" aria-hidden="true">
        <polygon points="${outline}" stroke-width="${3.5 * unit}"/>
        <circle class="start" cx="${track.nodes[0].x}" cy="${track.nodes[0].z}" r="${2.6 * unit}"/>
        ${`<circle class="other" r="${5 * unit}" hidden/>`.repeat(9)}
        <circle class="me" r="${5.5 * unit}" stroke-width="${1.6 * unit}"/>
      </svg>`;
    this.me = this.map.querySelector('.me')!;
    this.others = [...this.map.querySelectorAll<SVGCircleElement>('.other')];
    parent.append(this.cluster, this.map);
  }

  /** Giro máximo do carro: um número a cada mil giros, por dentro do arco. */
  setRedline(redline: number) {
    this.redline = redline;
    let marks = '';
    for (let value = 0; value * 1000 <= redline; value++) {
      const [x, y] = onCircle(ARC_START + (ARC_SWEEP * value * 1000) / redline, 39).split(' ');
      marks += `<text x="${x}" y="${y}">${value}</text>`;
    }
    this.cluster.querySelector('.marks')!.innerHTML = marks;
  }

  /** Dentro do carro o painel grande sai. */
  setInside(inside: boolean) {
    this.cluster.classList.toggle('is-inside', inside);
  }

  update(speedKmh: number, engine: { gear: number; rpm: number } | undefined, me: MapDot, others: readonly MapDot[]) {
    write(this.speed, String(Math.round(Math.abs(speedKmh))));
    if (engine) {
      const revs = Math.min(1, engine.rpm / this.redline);
      write(this.gear, engine.gear < 0 ? 'R' : String(engine.gear));
      write(this.rpm, `${Math.round(engine.rpm / 100) * 100} RPM`);
      this.revs.setAttribute('stroke-dasharray', `${(revs * 100).toFixed(1)} 100`);
      this.cluster.classList.toggle('shift', revs > SHIFT_AT);
    }
    place(this.me, me);
    this.others.forEach((dot, i) => {
      dot.toggleAttribute('hidden', !others[i]);
      if (others[i]) place(dot, others[i]);
    });
  }
}

function write(element: HTMLElement, text: string) {
  if (element.textContent !== text) element.textContent = text;
}

function place(dot: SVGCircleElement, { point, colour }: MapDot) {
  if (dot.style.fill !== colour) dot.style.fill = colour;
  dot.setAttribute('cx', point.x.toFixed(0));
  dot.setAttribute('cy', point.z.toFixed(0));
}
