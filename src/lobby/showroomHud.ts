import './showroom.css';
import { CATEGORIES } from '../career/careerData';
import type { CareerProgress } from '../career/CareerProgress';
import { CARS, isGt3, type CarId } from '../physics/carSpecs';
import type { Track } from '../tracks/Track';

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

function cardsOf(progress: CareerProgress, recordKey: string) {
  const best = Number(localStorage.getItem(recordKey));
  const time = best > 0 ? `${Math.floor(best / 60000)}:${((best % 60000) / 1000).toFixed(3).padStart(6, '0').replace('.', ',')}` : '--:--';
  const career = CATEGORIES.find((category) => category.id === progress.category)!;
  const next = career.events.find((event) => !progress.isDone(career, event));
  const event = next ? `<small>Próximo evento • ${career.name}</small><b>${next.name}</b><span>${next.laps} voltas • ${next.about}</span>`
    : `<small>Carreira • ${career.name}</small><b>Provas concluídas</b>`;
  return `<div>${event}</div><div><small>Sua melhor volta</small><b>${time}</b></div>`;
}

export function dressShowroom(root: HTMLElement, track: Track, progress: CareerProgress, recordKey: string, view: () => { car: CarId }, row: { small: number; measure(): void }) {
  const menu = root.querySelector<HTMLElement>('.start-menu')!;
  menu.classList.add('is-showroom');
  row.small = 0.86;
  row.measure();
  // Deitado, com o lado maior na horizontal.
  const points = track.nodes.map((node) => ({ x: node.z, z: -node.x }));
  const xs = points.map((node) => node.x), zs = points.map((node) => node.z);
  const minX = Math.min(...xs), minZ = Math.min(...zs);
  const scale = 200 / Math.max(Math.max(...xs) - minX, Math.max(...zs) - minZ);
  const width = (Math.max(...xs) - minX) * scale, height = (Math.max(...zs) - minZ) * scale;
  const count = track.nodes.length;
  const path = (from: number, to: number) => 'M' + points.slice(Math.floor(from * count), Math.ceil(to * count))
    .map((node) => `${((node.x - minX) * scale).toFixed(1)} ${((node.z - minZ) * scale).toFixed(1)}`).join('L');
  const km = ((count * track.spacing) / 1000).toFixed(3).replace('.', ',');
  const map = document.createElement('div');
  map.className = 'show-map';
  map.innerHTML = `<b><em>Interlagos</em> • ${km} km</b>
    <svg viewBox="-6 -6 ${width + 12} ${height + 12}">${neon('cyan', `${path(0, 1)}Z`)}${neon('warm', path(0, 0.13))}${neon('warm', path(0.45, 0.6))}</svg>`;

  const cards = document.createElement('div');
  cards.className = 'show-cards';
  const panel = document.createElement('div');
  panel.className = 'show-specs';
  menu.append(map, cards, panel);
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
