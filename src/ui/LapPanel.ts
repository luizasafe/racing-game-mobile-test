import './LapPanel.css';
import { formatLapTime, type LapSectors } from '../racing/LapTimer';

// No alto à esquerda da corrida: posição, tempo da volta, volta atual, os três setores,
// última e melhor volta e a tabela de quem está perto.

const SHOW_SECONDS = 6;

export interface LapPanelState {
  lap: number;
  /** 0 é sem limite de voltas. */
  laps: number;
  /** `null` quando corre sozinho ou antes da largada. */
  position: number | null;
  /** Quantos carros disputam a posição. */
  field: number;
  elapsedMs: number;
  lastLapMs: number | null;
  bestLapMs: number | null;
  totalMs: number;
  sectors: LapSectors;
  lastSectors: LapSectors;
  /** Setores já passados na volta: o índice do que está em andamento. */
  checkpoint: number;
}

export class LapPanel {
  readonly element = document.createElement('div');
  private readonly parts: Record<'place' | 'position' | 'field' | 'time' | 'lap' | 'last' | 'best' | 'total', HTMLElement>;
  private readonly sectorCells: HTMLElement[];
  private lastLap = 0;
  private showUntil = 0;

  constructor(parent: HTMLElement, ...rows: HTMLElement[]) {
    this.element.className = 'lap-display';
    this.element.innerHTML = `<div class="lap-head">
        <div class="lap-place" data-place hidden><b data-position></b><i data-field></i></div>
        <div class="lap-now"><strong data-time></strong><span data-lap></span></div>
      </div>
      <ol class="lap-sectors">${[1, 2, 3].map((n) => `<li>S${n}</li>`).join('')}</ol>
      <dl class="lap-times">
        <div><dt>Últ</dt><dd data-last></dd></div>
        <div><dt>Mel</dt><dd data-best></dd></div>
        <div><dt>Total</dt><dd data-total></dd></div>
      </dl>`;
    const part = (name: string) => this.element.querySelector<HTMLElement>(`[data-${name}]`)!;
    this.parts = {
      place: part('place'), position: part('position'), field: part('field'), time: part('time'), lap: part('lap'),
      last: part('last'), best: part('best'), total: part('total'),
    };
    this.sectorCells = [...this.element.querySelectorAll<HTMLElement>('.lap-sectors li')];
    this.element.append(...rows);
    parent.append(this.element);
  }

  update({ lap, laps, position, field, elapsedMs, lastLapMs, bestLapMs, totalMs, sectors, lastSectors, checkpoint }: LapPanelState) {
    const { parts } = this, now = performance.now();
    if (lap > this.lastLap && lastLapMs !== null) this.showUntil = now + SHOW_SECONDS * 1000;
    // De volta ao grid ou no flashback: o aviso da volta desfeita sai.
    else if (lap < this.lastLap) this.showUntil = 0;
    this.lastLap = lap;
    parts.place.hidden = position === null;
    if (position !== null) {
      write(parts.position, String(position));
      write(parts.field, `/${field}`);
    }
    write(parts.time, formatLapTime(elapsedMs));
    write(parts.lap, laps ? `Volta ${Math.min(Math.max(lap, 1), laps)}/${laps}` : lap ? `Volta ${lap}` : 'Volta —');
    const crossed = now < this.showUntil;
    // Ao cruzar a linha, os três setores da volta que acabou ficam mais um pouco.
    const shown = crossed ? lastSectors : sectors;
    this.sectorCells.forEach((cell, i) => {
      const split = shown[i];
      const state = split ? split.mark : !crossed && lap > 0 && i === checkpoint ? 'now' : '';
      if (cell.className !== state) cell.className = state;
      write(cell, split ? formatSector(split.ms) : `S${i + 1}`);
    });
    parts.total.parentElement!.hidden = !crossed || !laps;
    // Uma linha só: sem o zero à esquerda, as duas voltas cabem lado a lado.
    write(parts.last, formatLapTime(lastLapMs).replace(/^0/, ''));
    write(parts.best, formatLapTime(bestLapMs).replace(/^0/, ''));
    write(parts.total, formatLapTime(totalMs));
  }
}

/** Segundos; acima de um minuto, com o minuto na frente. */
function formatSector(ms: number) {
  return ms < 60000 ? (Math.floor(ms) / 1000).toFixed(3) : formatLapTime(ms).slice(1, -2);
}

function write(element: HTMLElement, text: string) {
  if (element.textContent !== text) element.textContent = text;
}
