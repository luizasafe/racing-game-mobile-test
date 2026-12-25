import './LapPanel.css';
import { formatLapTime } from '../racing/LapTimer';

// No alto à esquerda da corrida: posição, tempo da volta, volta atual e a tabela de quem
// está perto. Os outros tempos aparecem por uns segundos ao cruzar a linha.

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
}

export class LapPanel {
  readonly element = document.createElement('div');
  private readonly parts: Record<'place' | 'position' | 'field' | 'time' | 'lap' | 'times' | 'last' | 'best' | 'total', HTMLElement>;
  private lastLap = 0;
  private showUntil = 0;

  constructor(parent: HTMLElement, ...rows: HTMLElement[]) {
    this.element.className = 'lap-display';
    this.element.innerHTML = `<div class="lap-head">
        <div class="lap-place" data-place hidden><b data-position></b><i data-field></i></div>
        <div class="lap-now"><strong data-time></strong><span data-lap></span></div>
      </div>
      <dl class="lap-times" data-times hidden>
        <div><dt>Última</dt><dd data-last></dd></div>
        <div><dt>Melhor</dt><dd data-best></dd></div>
        <div><dt>Total</dt><dd data-total></dd></div>
      </dl>`;
    const part = (name: string) => this.element.querySelector<HTMLElement>(`[data-${name}]`)!;
    this.parts = {
      place: part('place'), position: part('position'), field: part('field'), time: part('time'), lap: part('lap'),
      times: part('times'), last: part('last'), best: part('best'), total: part('total'),
    };
    this.parts.times.before(...rows);
    parent.append(this.element);
  }

  update({ lap, laps, position, field, elapsedMs, lastLapMs, bestLapMs, totalMs }: LapPanelState) {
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
    // Sem número de voltas a graça é bater o próprio tempo: a melhor fica sempre à vista.
    const best = bestLapMs !== null && (crossed || !laps);
    parts.times.hidden = !crossed && !best;
    parts.last.parentElement!.hidden = !crossed;
    parts.best.parentElement!.hidden = !best;
    parts.total.parentElement!.hidden = !crossed || !laps;
    write(parts.last, formatLapTime(lastLapMs));
    write(parts.best, formatLapTime(bestLapMs));
    write(parts.total, formatLapTime(totalMs));
  }
}

function write(element: HTMLElement, text: string) {
  if (element.textContent !== text) element.textContent = text;
}
