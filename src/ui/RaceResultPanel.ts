import './RaceSetup.css';
import { formatLapTime } from '../racing/LapTimer';
import type { RaceResult } from '../racing/RaceSession';

// A tela de resultado, depois da bandeirada.

export class RaceResultPanel {
  private readonly overlay = document.createElement('div');
  private readonly title: HTMLElement;
  private readonly table: HTMLElement;
  private readonly againButton: HTMLElement;

  constructor(private readonly parent: HTMLElement, actions: { again(): void; menu(): void }) {
    this.overlay.className = 'race-setup race-result';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `<section class="setup-card" role="dialog" aria-label="Resultado da corrida">
      <h2 aria-live="polite"></h2>
      <dl></dl>
      <div class="setup-actions">
        <button type="button" class="setup-back">MENU</button>
        <button type="button" class="setup-go">CORRER DE NOVO</button>
      </div>
    </section>`;
    this.title = this.overlay.querySelector('h2')!;
    this.table = this.overlay.querySelector('dl')!;
    this.overlay.querySelector('.setup-back')!.addEventListener('click', () => actions.menu());
    this.againButton = this.overlay.querySelector('.setup-go')!;
    this.againButton.addEventListener('click', () => actions.again());
    parent.append(this.overlay);
  }

  get isOpen() {
    return !this.overlay.hidden;
  }

  /** `otherName` é o outro carro na corrida, se houver. Pode ser chamado de novo quando ele chegar. */
  show(result: RaceResult, otherName: string) {
    const { laps, position, timeMs, lapTimesMs, otherTimeMs } = result;
    const rows: [string, string][] = [
      [`Tempo total (${laps} ${laps === 1 ? 'volta' : 'voltas'})`, formatLapTime(timeMs)],
    ];
    if (lapTimesMs.length > 1) rows.push(['Melhor volta', formatLapTime(Math.min(...lapTimesMs))]);
    if (position !== null) {
      rows.push([otherName, otherTimeMs === null
        ? 'ainda na pista'
        : `${otherTimeMs < timeMs ? '−' : '+'}${(Math.abs(otherTimeMs - timeMs) / 1000).toFixed(3).replace('.', ',')} s`]);
    }
    if (lapTimesMs.length > 0) {
      rows.push(...lapTimesMs.map((ms, i): [string, string] => [`Volta ${i + 1}`, formatLapTime(ms)]));
    }
    this.open(position === null ? 'Bandeirada!' : position === 1 ? 'Você venceu!' : 'Você chegou em 2º', rows, 'CORRER DE NOVO');
  }

  /** Tomada de tempo com um amigo; `friendMs` é nulo enquanto ele não termina. */
  showTrial(ownMs: number, friendMs: number | null) {
    const title = friendMs === null ? 'Tomada de tempo'
      : ownMs === friendMs ? 'Tempos iguais!' : ownMs < friendMs ? 'Você foi mais rápido!' : 'Seu amigo foi mais rápido';
    const rows: [string, string][] = [['Sua volta', formatLapTime(ownMs)], ['Amigo', friendMs === null ? 'ainda na volta' : formatLapTime(friendMs)]];
    if (friendMs !== null) rows.push(['Diferença', `${(Math.abs(friendMs - ownMs) / 1000).toFixed(3).replace('.', ',')} s`]);
    this.open(title, rows, 'DE NOVO');
  }

  private open(title: string, rows: [string, string][], again: string) {
    this.title.textContent = title;
    this.againButton.textContent = again;
    this.table.replaceChildren(...rows.map(([label, value]) => {
      const row = document.createElement('div');
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value;
      row.append(dt, dd);
      return row;
    }));
    this.overlay.hidden = false;
    this.parent.classList.add('is-race-result');
  }

  close() {
    this.overlay.hidden = true;
    this.parent.classList.remove('is-race-result');
  }
}
