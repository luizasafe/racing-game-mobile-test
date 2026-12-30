import './showroom.css';
import { CATEGORIES } from '../career/careerData';
import type { CareerProgress } from '../career/CareerProgress';
import { TRACK } from '../tracks/trackConfigs';
import { CARS, isGt3, type CarId } from '../physics/carSpecs';
import { drawOutline } from './trackOutlines';

// Por cima do fundo do lobby: o traçado no céu e os painéis de informação.

/** Brilho no trecho laranja do traçado, ao escolher uma prova. */
export function pulseShowroomMap() {
  for (const path of document.querySelectorAll('.show-map .warm')) {
    path.classList.remove('is-pulse');
    void path.getBoundingClientRect();
    path.classList.add('is-pulse');
  }
}

const HP = 1.3596;
/** Peso do piloto que a ficha da física soma ao do carro. */
const DRIVER_KG = 80;

function specsOf(id: CarId) {
  const spec = CARS[id].spec;
  const { curve, peakTorque } = spec.engine;
  const power = Math.max(...curve.map(([rpm, share]) => (peakTorque * share * rpm * Math.PI) / 30000 * HP));
  const downforce = (spec.aero.downforce * (200 / 3.6) ** 2) / 9.81;
  const number = (value: number) => Math.round(value).toLocaleString('pt-BR');
  return [
    ['Potência', `${number(Math.round(power / 5) * 5)} cv`, power / 620],
    ['Peso', `${number(spec.mass - DRIVER_KG)} kg`, (spec.mass - DRIVER_KG) / 1500],
    ['Downforce a 200', `${number(downforce)} kg`, downforce / 800],
    ['Velocidade máx.', `${number(spec.topSpeed)} km/h`, spec.topSpeed / 320],
  ] as const;
}

/** O brilho é feito de traços largos e transparentes: o Safari ignora `filter` dentro do SVG. */
const neon = (tone: 'cyan' | 'warm', d: string) => ['halo', 'glow', 'core'].map((layer) => `<path class="${tone} ${layer}" d="${d}"/>`).join('');

/** Rastro atrás do carrinho, em [comprimento na volta, largura, opacidade]. */
const TRAIL = [[0.16, 2.8, 0.3], [0.1, 3.4, 0.5], [0.045, 4.2, 0.85]];
const LAP_MS = 12000;
/** Quadro do desenho da pista, nas unidades do SVG. */
const MAP_WIDTH = 200, MAP_HEIGHT = 124;
/** Pontos do traçado guardados para desenhar o rastro. */
const SAMPLES = 360;

/** O carrinho visto de cima, com o bico para a direita. */
const CAR = `<ellipse class="car-halo" rx="13" ry="9"/>
  <path class="car-wheels" d="M-7.5-6h4v2h-4zM-7.5 4h4v2h-4zM3.5-6h4v2h-4zM3.5 4h4v2h-4z"/>
  <path class="car-body" d="M10 0C10-3 8-4.5 4-4.8L-6-5C-9-5-9.5-3.5-9.5 0S-9 5-6 5L4 4.800C8 4.500 10 3 10 0Z"/>
  <path class="car-stripe" d="M-9-1.200H9.500V1.200H-9z"/>
  <path class="car-glass" d="M3-3L-2.500-3.200V3.200L3 3C4.200 1 4.200-1 3-3Z"/>
  <path class="car-wing" d="M-10-5.500h1.800v11h-1.800z"/>`;

/** Marca de largada e chegada: um quadriculado atravessado na linha. */
const FLAG = [0, 1, 2, 3, 4, 5].flatMap((row) => [0, 1].map((column) =>
  `<rect class="${(row + column) % 2 ? 'flag-dark' : 'flag-light'}" x="${column * 2.6 - 2.6}" y="${row * 2.6 - 7.8}" width="2.6" height="2.6"/>`)).join('');

const SVG = 'http://www.w3.org/2000/svg';

/** O carrinho dá a volta no traçado, e o setor em que ele está acende. */
function animateLap(menu: HTMLElement, svg: SVGSVGElement, sectors: number[]) {
  const element = (tag: string, name: string) => {
    const node = document.createElementNS(SVG, tag);
    node.setAttribute('class', name);
    svg.append(node);
    return node;
  };
  // O rastro é desenhado ponto a ponto: com `stroke-dasharray`, o Safari repete o
  // traço ao longo de um caminho comprido e aparecem falhas na linha.
  const trail = TRAIL.map(([share, width, opacity]) => {
    const path = element('path', 'runner') as SVGPathElement;
    path.style.cssText = `stroke-width:${width};stroke-opacity:${opacity}`;
    return { path, share };
  });
  const line = svg.querySelector<SVGPathElement>('.core')!, total = line.getTotalLength();
  const at = (along: number) => line.getPointAtLength((along + total) % total);
  const samples = Array.from({ length: SAMPLES }, (_, i) => at((i / SAMPLES) * total));
  const xy = ({ x, y }: DOMPoint) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const tail = (share: number, lengthShare: number) => {
    const points = [at((share - lengthShare) * total)];
    for (let i = Math.floor((share - lengthShare) * SAMPLES) + 1; i < share * SAMPLES; i++) points.push(samples[(i + SAMPLES) % SAMPLES]);
    points.push(at(share * total));
    return 'M' + points.map(xy).join('L');
  };
  const place = (node: Element, along: number) => {
    const point = at(along), before = at(along - 2), after = at(along + 2);
    const angle = Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI;
    node.setAttribute('transform', `translate(${point.x} ${point.y}) rotate(${angle})`);
  };
  const flag = element('g', 'flag');
  flag.innerHTML = FLAG;
  place(flag, 0);
  const car = element('g', 'car');
  car.innerHTML = CAR;
  const lit = [...svg.querySelectorAll('.sector')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    // Com o menu fora da tela (na corrida), não custa nada.
    if (menu.hidden || still.matches) return;
    const share = (now % LAP_MS) / LAP_MS, along = share * total;
    for (const trace of trail) trace.path.setAttribute('d', tail(share, trace.share));
    place(car, along);
    lit.forEach((sector, i) => sector.classList.toggle('is-on', share >= sectors[i] && share < (sectors[i + 1] ?? 1)));
  };
  requestAnimationFrame(frame);
}

function cardsOf(progress: CareerProgress, recordKey: string) {
  const best = Number(localStorage.getItem(recordKey));
  const time = best > 0 ? `${Math.floor(best / 60000)}:${((best % 60000) / 1000).toFixed(3).padStart(6, '0').replace('.', ',')}` : '--:--';
  const career = CATEGORIES.find((category) => category.id === progress.category)!;
  const next = career.events.find((event) => !progress.isDone(career, event));
  const event = next ? `<small>Próximo evento • ${career.name}</small><b>${next.name}</b><span>${next.laps} voltas • ${next.about}</span>`
    : `<small>Carreira • ${career.name}</small><b>Provas concluídas</b>`;
  return `<div>${event}</div><div><small>Sua melhor volta • ${TRACK.name}</small><b>${time}</b></div>`;
}

export function dressShowroom(root: HTMLElement, progress: CareerProgress, recordKey: string, view: () => { car: CarId }, row: { small: number; measure(): void }) {
  const menu = root.querySelector<HTMLElement>('.start-menu')!;
  menu.classList.add('is-showroom');
  row.small = 0.86;
  row.measure();
  const track = drawOutline();
  const xs = track.points.map((point) => point.x), ys = track.points.map((point) => point.y);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX, spanY = Math.max(...ys) - minY;
  // Toda pista cabe no mesmo quadro, para o cartão não mudar de tamanho.
  const scale = Math.min(MAP_WIDTH / spanX, MAP_HEIGHT / spanY);
  const left = (MAP_WIDTH - spanX * scale) / 2, top = (MAP_HEIGHT - spanY * scale) / 2;
  const screen = track.points.map(({ x, y }) => `${((x - minX) * scale + left).toFixed(1)} ${((y - minY) * scale + top).toFixed(1)}`);
  const count = screen.length;
  const path = (from: number, to: number) => 'M' + screen.slice(Math.floor(from * count), Math.ceil(to * count) + 1).join('L');
  const km = (track.meters / 1000).toFixed(3).replace('.', ',');
  const map = document.createElement('div');
  map.className = 'show-map';
  map.innerHTML = `<b><em>${track.name}</em> • ${km} km</b>
    <svg viewBox="-6 -6 ${MAP_WIDTH + 12} ${MAP_HEIGHT + 12}">${neon('cyan', `${path(0, 1)}Z`)}${track.sectors.map((from, i) =>
      `<g class="sector">${neon('warm', path(from, track.sectors[i + 1] ?? 1) + (i === track.sectors.length - 1 ? `L${screen[0]}` : ''))}</g>`).join('')}</svg>
    ${track.ready ? '' : '<span class="show-soon">Em breve</span>'}`;

  const cards = document.createElement('div');
  cards.className = 'show-cards';
  const panel = document.createElement('div');
  panel.className = 'show-specs';
  menu.append(map, cards, panel);
  animateLap(menu, map.querySelector('svg')!, track.sectors);
  let shown: CarId | null = null;
  // Carro, prova e melhor volta mudam fora daqui; o menu escondido não precisa de nada.
  setInterval(() => {
    if (!menu.offsetParent) return;
    const html = cardsOf(progress, recordKey);
    if (cards.innerHTML !== html) cards.innerHTML = html;
    const { car } = view();
    if (car === shown) return;
    shown = car;
    panel.innerHTML = `<small>${isGt3(car) ? 'Classe GT3' : 'Novatos'} • ficha do carro</small>` + specsOf(car)
      .map(([label, value, share]) => `<p><span>${label}</span><b>${value}</b><i style="--share:${Math.min(1, share).toFixed(2)}"></i></p>`).join('');
  }, 200);
}
