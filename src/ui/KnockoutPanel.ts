import './KnockoutPanel.css';
import garage from '../lobby/assets/showroom.webp';
import { PLAYER } from '../career/championship';
import type { Team } from '../vehicles/gt3Livery';
import { formatLapTime } from '../racing/LapTimer';
import type { KnockoutQualifying, PilotState } from '../racing/KnockoutQualifying';

// O box da classificação do campeonato: tela de tempos, mapa ao vivo e os botões.
// Na pista, a faixa com o relógio, o lugar do jogador e o botão de voltar ao box.

const STATES: Record<PilotState, string> = { box: 'Box', leaving: 'Saindo', fast: 'Volta rápida', returning: 'Voltando', out: 'Eliminado' };
/** Sem o zero à esquerda. */
const lapTime = (ms: number | null) => (ms === null ? '—' : formatLapTime(ms).replace(/^0/, ''));
const gap = (ms: number) => `+${(ms / 1000).toFixed(3)}`;
const minutes = (seconds: number) => `${Math.floor(Math.ceil(seconds) / 60)}:${String(Math.ceil(seconds) % 60).padStart(2, '0')}`;
const NS = 'http://www.w3.org/2000/svg';

export interface KnockoutActions {
  /** Botão laranja: volta lançada, próxima parte ou corrida, conforme a hora. */
  go(): void;
  finishPart(): void;
  setup(): void;
  quit(): void;
  /** Da pista para o box. */
  box(): void;
}

export class KnockoutPanel {
  readonly element = document.createElement('div');
  /** O tempo do box corre mais rápido. */
  fast = false;
  private readonly strip = document.createElement('div');
  private readonly map: SVGSVGElement;
  private readonly dots = new Map<string, SVGGElement>();
  private title = '';
  private written = '';

  constructor(
    parent: HTMLElement,
    private readonly session: KnockoutQualifying,
    /** Os pontos do meio da pista, um a cada tantos metros. */
    private readonly nodes: readonly { x: number; z: number }[],
    private readonly teamOf: (pilot: string) => Team,
    actions: KnockoutActions,
  ) {
    this.element.className = 'knockout';
    this.element.hidden = true;
    this.element.style.setProperty('--garage', `url("${garage}")`);
    const xs = nodes.map(({ x }) => x), zs = nodes.map(({ z }) => z), left = Math.min(...xs), top = Math.min(...zs);
    const width = Math.max(...xs) - left, height = Math.max(...zs) - top, unit = Math.max(width, height) / 100, pad = unit * 7;
    this.element.style.setProperty('--unit', String(unit));
    this.element.innerHTML = `<header><h2>CLASSIFICAÇÃO</h2><ol>${[1, 2, 3].map((n) => `<li>Q${n}</li>`).join('')}</ol><span data-where></span>
        <p><small>TEMPO<br>RESTANTE</small><b data-clock></b></p></header>
      <section class="knockout-map"><h3>AO VIVO NA PISTA</h3>
        <svg viewBox="${left - pad} ${top - pad} ${width + 2 * pad} ${height + 2 * pad}" aria-hidden="true"><polygon points="${nodes.filter((_, i) => i % 3 === 0).map(({ x, z }) => `${x.toFixed(0)},${z.toFixed(0)}`).join(' ')}"/></svg>
        <p data-count></p></section>
      <section class="knockout-times"><table><thead><tr><th>Pos</th><th>Piloto</th><th class="car">Carro</th><th>Setores</th><th>Melhor</th><th>Dif.</th><th class="now">Agora</th></tr></thead><tbody></tbody></table></section>
      <footer><button type="button" data-quit>SAIR</button><button type="button" data-fast aria-pressed="false">AVANÇAR TEMPO</button><button type="button" data-finish></button><button type="button" data-setup>ACERTO</button>
        <span data-note role="status"></span><button type="button" class="knockout-go" data-go></button></footer>`;
    this.map = this.element.querySelector('svg')!;
    const on = (name: string, act: () => void) => this.part(name).addEventListener('click', act);
    on('go', () => actions.go());
    on('quit', () => actions.quit());
    on('setup', () => actions.setup());
    on('finish', () => actions.finishPart());
    on('fast', () => { this.fast = !this.fast; this.refresh(); });

    this.strip.className = 'knockout-strip';
    this.strip.hidden = true;
    this.strip.innerHTML = '<b></b><span></span><button type="button">BOX</button>';
    // `pointerdown`: com outro dedo no pedal, o Safari não manda o clique.
    this.strip.querySelector('button')!.addEventListener('pointerdown', (event) => { event.stopPropagation(); actions.box(); });
    parent.append(this.element, this.strip);
  }

  private part(name: string) {
    return this.element.querySelector<HTMLElement>(`[data-${name}]`)!;
  }

  get open() {
    return !this.element.hidden;
  }

  /** O box, com a pista e o tempo no alto. */
  show(where = this.title) {
    this.title = where;
    this.fast = false;
    this.strip.hidden = true;
    this.element.hidden = false;
    this.written = '';
    this.refresh();
  }

  /** O jogador foi para a pista: fica só a faixa. */
  drive() {
    this.element.hidden = true;
    this.strip.hidden = false;
    this.refresh();
  }

  hide() {
    this.element.hidden = this.strip.hidden = true;
  }

  /** Chame algumas vezes por segundo. */
  refresh() {
    const { session } = this;
    if (!this.strip.hidden) {
      const { place, cutMs } = session;
      write(this.strip.querySelector('b')!, `${session.name} · ${session.clock > 0 ? minutes(session.clock) : 'ÚLTIMA VOLTA'}`);
      const safe = !session.advancing || (place !== null && place <= session.advancing);
      this.strip.classList.toggle('is-danger', !safe);
      write(this.strip.querySelector('span')!, [place ? `${place}º` : 'Sem tempo', ...(cutMs ? [`Corte ${lapTime(cutMs)}`] : [])].join(' · '));
      return;
    }
    if (!this.open) return;
    const running = session.phase === 'running', done = session.phase === 'done';
    this.element.classList.toggle('is-over', !running);
    [...this.element.querySelectorAll('header li')].forEach((item, i) => {
      item.className = i === session.part ? 'is-now' : i < session.part ? 'is-done' : '';
    });
    write(this.part('where'), this.title);
    write(this.part('clock'), minutes(session.clock));
    this.drawTable();
    this.drawMap();
    const cut = !session.playerIn, next = `Q${session.part + 2}`;
    write(this.part('go'), done ? 'IR PARA A CORRIDA' : !running ? cut ? 'VER O GRID' : `IR PARA O ${next}` : 'VOLTA LANÇADA');
    (this.part('go') as HTMLButtonElement).disabled = running && !session.canLeave;
    this.part('fast').hidden = this.part('finish').hidden = !running;
    this.part('fast').setAttribute('aria-pressed', String(this.fast));
    write(this.part('finish'), `FIM DO ${session.name}`);
    const slot = session.grid.indexOf(PLAYER) + 1;
    write(this.part('note'), done ? slot === 1 ? 'A pole é sua!' : `Você larga em ${slot}º.`
      : running ? session.advancing ? `Os ${session.advancing} primeiros vão ao ${next}.` : 'Vale a pole.'
        : cut ? `Você parou no ${session.name} e larga em ${slot}º.` : `Você está no ${next}!`);
  }

  private drawTable() {
    const { rows, advancing, phase } = this.session;
    const html = rows.map(({ name, state, bestMs, gapMs, sectors }, i) => {
      const { base, accent, number } = this.teamOf(name);
      const classes = [name === PLAYER && 'is-you', state === 'out' && 'is-out', phase === 'running' && advancing && i === advancing && 'is-cut'].filter(Boolean).join(' ');
      return `<tr class="${classes}"><td>${bestMs === null && state !== 'out' ? '–' : i + 1}</td><th scope="row">${name}</th>
        <td class="car"><i style="--base:${base};--accent-car:${accent}"></i>${number}</td>
        <td class="marks">${[0, 1, 2].map((k) => `<i class="${sectors[k] ?? ''}"></i>`).join('')}</td>
        <td class="best">${lapTime(bestMs)}</td><td class="gap">${gapMs ? gap(gapMs) : ''}</td><td class="now is-${state}">${STATES[state]}</td></tr>`;
    }).join('');
    if (html === this.written) return;
    this.written = html;
    this.element.querySelector('tbody')!.innerHTML = html;
  }

  private drawMap() {
    const { dots } = this.session, spacing = 1 / this.nodes.length;
    for (const [name, dot] of this.dots) if (!dots.some((other) => other.name === name)) { dot.remove(); this.dots.delete(name); }
    for (const { name, meters } of dots) {
      let dot = this.dots.get(name);
      if (!dot) {
        const { base, number } = this.teamOf(name);
        dot = document.createElementNS(NS, 'g');
        dot.innerHTML = `<circle style="fill:${base}"/><text>${number}</text>`;
        this.map.append(dot);
        this.dots.set(name, dot);
      }
      const { x, z } = this.nodes[Math.floor(meters / (this.length * spacing)) % this.nodes.length];
      dot.setAttribute('transform', `translate(${x} ${z})`);
    }
    write(this.part('count'), dots.length ? `${dots.length} ${dots.length === 1 ? 'carro' : 'carros'} na pista` : 'Pista vazia');
  }

  /** Comprimento da volta, em metros. */
  length = 1;
}

function write(element: HTMLElement, text: string) {
  if (element.textContent !== text) element.textContent = text;
}
