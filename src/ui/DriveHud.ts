import './DriveHud.css';
import type { Track } from '../tracks/Track';

// Velocidade, marcha, linha de giro e mapa da pista. O mapa é a luminária do lobby:
// o trecho já andado da volta fica aceso.
// Dentro do carro o volante já tem painel, então aqui fica só a velocidade e a marcha, no alto.

export interface MapDot { point: { x: number; z: number }; colour: string }

/** Acima desta fração do giro máximo, a linha acende: hora de trocar. */
const SHIFT_AT = 0.93;
export class DriveHud {
  private readonly cluster = document.createElement('div');
  private readonly map = document.createElement('div');
  private readonly speed: HTMLElement;
  private readonly gear: HTMLElement;
  private readonly revs: HTMLElement;
  private readonly done: SVGPolylineElement[];
  private readonly trackLength: number;
  private readonly me: SVGCircleElement;
  private readonly others: SVGCircleElement[];

  constructor(parent: HTMLElement, track: Track, private redline: number, hasEngine: boolean) {
    this.trackLength = track.nodes.length * track.spacing;
    this.cluster.className = 'drive-cluster';
    this.cluster.innerHTML = '<div class="revs"><i></i></div><strong class="gear">N</strong><strong class="speed">0</strong><span class="unit">km/h</span>';
    this.cluster.classList.toggle('no-engine', !hasEngine);
    this.speed = this.cluster.querySelector('.speed')!;
    this.gear = this.cluster.querySelector('.gear')!;
    this.revs = this.cluster.querySelector('.revs i')!;

    const xs = track.nodes.map((node) => node.x), zs = track.nodes.map((node) => node.z);
    const left = Math.min(...xs), top = Math.min(...zs);
    const width = Math.max(...xs) - left, height = Math.max(...zs) - top;
    const unit = Math.max(width, height) / 100;
    const outline = track.nodes.filter((_, i) => i % 4 === 0).map((node) => `${node.x.toFixed(0)},${node.z.toFixed(0)}`).join(' ');
    this.map.className = 'track-map';
    this.map.innerHTML = `<svg viewBox="${left - 7 * unit} ${top - 7 * unit} ${width + 14 * unit} ${height + 14 * unit}" aria-hidden="true">
        <polygon class="edge" points="${outline}" stroke-width="${7.5 * unit}"/>
        <polygon points="${outline}" stroke-width="${2.6 * unit}"/>
        ${[7, 3].map((width) => `<polyline points="${outline} ${outline.split(' ')[0]}" pathLength="100" stroke-dasharray="0 200" stroke-width="${width * unit}"/>`).join('')}
        ${`<circle class="other" r="${4 * unit}" stroke-width="${1.2 * unit}" hidden/>`.repeat(9)}
        <circle class="me" r="${4.8 * unit}" stroke-width="${1.7 * unit}"/>
      </svg>`;
    this.me = this.map.querySelector('.me')!;
    this.done = [...this.map.querySelectorAll('polyline')];
    this.others = [...this.map.querySelectorAll<SVGCircleElement>('.other')];
    parent.append(this.cluster, this.map);
  }

  /** Giro máximo do carro: o fim da linha. */
  setRedline(redline: number) {
    this.redline = redline;
  }

  /** Dentro do carro o painel grande sai. */
  setInside(inside: boolean) {
    this.cluster.classList.toggle('is-inside', inside);
  }

  update(speedKmh: number, engine: { gear: number; rpm: number } | undefined, meters: number, me: MapDot, others: readonly MapDot[]) {
    write(this.speed, String(Math.round(Math.abs(speedKmh))));
    if (engine) {
      const revs = Math.min(1, engine.rpm / this.redline);
      write(this.gear, engine.gear < 0 ? 'R' : String(engine.gear));
      this.revs.style.transform = `scaleX(${revs.toFixed(3)})`;
      this.cluster.classList.toggle('shift', revs > SHIFT_AT);
    }
    // No grid, atrás da linha, a volta ainda não começou.
    const lit = `${meters > 0 ? ((meters % this.trackLength) / this.trackLength * 100).toFixed(1) : 0} 200`;
    if (this.done[0].getAttribute('stroke-dasharray') !== lit) for (const line of this.done) line.setAttribute('stroke-dasharray', lit);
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
