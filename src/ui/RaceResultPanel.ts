import './RaceSetup.css';
import { formatLapTime } from '../racing/LapTimer';
import type { RaceResult } from '../racing/RaceSession';

// A tela de resultado, depois da bandeirada.

const seconds = (ms: number) => (Math.abs(ms) / 1000).toFixed(3).replace('.', ',');

/** A partir de tantos adversários, o resultado mostra a classificação numerada. */
const GRID = 4;

/** Quantas posições ganhou (ou perdeu) desde a largada. */
const placesGained = (gained: number) => gained > 0 ? `+${gained} desde a largada`
  : gained < 0 ? `−${-gained} desde a largada` : 'mesma posição da largada';

export class RaceResultPanel {
  private readonly overlay = document.createElement('div');
  private readonly title: HTMLElement;
  private readonly table: HTMLElement;
  private readonly againButton: HTMLElement;
  private readonly menuButton: HTMLElement;
  private readonly note: HTMLElement;
  private confettiContainer: HTMLElement | null = null;

  constructor(private readonly parent: HTMLElement, actions: { again(): void; menu(): void }) {
    this.overlay.className = 'race-setup race-result';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `<section class="setup-card" role="dialog" aria-label="Resultado da corrida">
      <h2 aria-live="polite"></h2>
      <p class="result-note"></p>
      <dl></dl>
      <div class="setup-actions">
        <button type="button" class="setup-back">MENU</button>
        <button type="button" class="setup-go">CORRER DE NOVO</button>
      </div>
    </section>`;
    this.title = this.overlay.querySelector('h2')!;
    this.table = this.overlay.querySelector('dl')!;
    this.note = this.overlay.querySelector('.result-note')!;
    this.menuButton = this.overlay.querySelector('.setup-back')!;
    this.menuButton.addEventListener('click', () => actions.menu());
    this.againButton = this.overlay.querySelector('.setup-go')!;
    this.againButton.addEventListener('click', () => actions.again());
    parent.append(this.overlay);
  }

  get isOpen() {
    return !this.overlay.hidden;
  }

  /** Pode ser chamado de novo quando mais alguém chegar. `careerNote`: o que a prova da carreira rendeu. */
  show({ laps, position, timeMs, lapTimesMs, others, startPosition = null }: RaceResult, careerNote: string | null = null, next = 'CORRER DE NOVO') {
    const rows: [string, string][] = [
      [`Tempo total (${laps} ${laps === 1 ? 'volta' : 'voltas'})`, formatLapTime(timeMs)],
    ];
    if (lapTimesMs.length > 1) rows.push(['Melhor volta', formatLapTime(Math.min(...lapTimesMs))]);
    if (position !== null && startPosition !== null) rows.push(['Posições', placesGained(startPosition - position)]);
    const gap = (other: number | null) => (other === null ? 'ainda na pista' : `${other < timeMs ? '−' : '+'}${seconds(other - timeMs)} s`);
    const places = others.map(({ name, timeMs: other }): [string, string] => [name, gap(other)]);
    // Com o grid cheio, a classificação inteira, com o jogador no lugar dele.
    if (places.length >= GRID && position !== null) {
      places.splice(position - 1, 0, ['Você', formatLapTime(timeMs)]);
      rows.push(...places.map(([name, value], i): [string, string] => [`${i + 1}º ${name}`, value]));
    } else rows.push(...places);
    rows.push(...lapTimesMs.map((ms, i): [string, string] => [`Volta ${i + 1}`, formatLapTime(ms)]));
    this.open(position === null ? 'Bandeirada!' : position === 1 ? 'Você venceu!' : `Você chegou em ${position}º`, rows, next, careerNote);
    // Confete só na vitória, e só uma vez por abertura da tela.
    if (position === 1) this.celebrate();
  }

  /** Tomada de tempo com amigos; o tempo é nulo em quem ainda não terminou. */
  showTrial(ownMs: number, others: readonly { name: string; timeMs: number | null }[]) {
    const done = others.filter((other): other is { name: string; timeMs: number } => other.timeMs !== null).sort((a, b) => a.timeMs - b.timeMs);
    const best = done[0];
    const title = !best || done.length < others.length ? 'Tomada de tempo'
      : ownMs === best.timeMs ? 'Tempos iguais!' : ownMs < best.timeMs ? 'Você foi mais rápido!' : `${best.name} foi mais rápido`;
    const rows: [string, string][] = [['Sua volta', formatLapTime(ownMs)]];
    for (const { name, timeMs } of done) rows.push([name, `${formatLapTime(timeMs)} (${timeMs < ownMs ? '−' : '+'}${seconds(timeMs - ownMs)} s)`]);
    for (const { name, timeMs } of others) if (timeMs === null) rows.push([name, 'ainda na volta']);
    this.open(title, rows, 'DE NOVO');
  }

  private open(title: string, rows: [string, string][], again: string, careerNote: string | null = null) {
    this.title.textContent = title;
    this.againButton.textContent = again;
    this.note.textContent = careerNote;
    this.menuButton.textContent = careerNote === null ? 'MENU' : 'CARREIRA';
    this.table.replaceChildren(...rows.map(([label, value], i) => {
      const row = document.createElement('div');
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = label;
      row.classList.toggle('is-you', label.endsWith('º Você'));
      dd.textContent = value;
      row.append(dt, dd);
      row.style.animationDelay = `${0.12 + i * 0.08}s`;
      row.classList.add('result-row');
      return row;
    }));
    this.overlay.hidden = false;
    this.parent.classList.add('is-race-result');
    if (title.includes('venceu') || title.includes('Você')) {
      this.title.classList.add('result-pulse');
      setTimeout(() => this.title.classList.remove('result-pulse'), 900);
    }
  }

  /** Confete leve só quando o jogador vence. Some sozinho. */
  private celebrate() {
    if (this.confettiContainer) return;
    const container = document.createElement('div');
    container.className = 'confetti-container';
    container.setAttribute('aria-hidden', 'true');
    // 48 pedaços: leve o bastante para o iPhone.
    for (let i = 0; i < 48; i++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.setProperty('--x', `${(Math.random() * 100).toFixed(1)}%`);
      piece.style.setProperty('--delay', `${(Math.random() * 0.6).toFixed(2)}s`);
      piece.style.setProperty('--duration', `${(2.4 + Math.random() * 1.6).toFixed(2)}s`);
      piece.style.setProperty('--color', ['#ff6b35', '#f7c948', '#4ecdc4', '#45b7d1', '#f9f871', '#ff9ff3'][i % 6]);
      container.append(piece);
    }
    this.overlay.append(container);
    this.confettiContainer = container;
    // Remove depois da animação para não ficar no DOM.
    setTimeout(() => {
      container.remove();
      this.confettiContainer = null;
    }, 4500);
  }

  close() {
    this.overlay.hidden = true;
    this.parent.classList.remove('is-race-result');
    if (this.confettiContainer) {
      this.confettiContainer.remove();
      this.confettiContainer = null;
    }
  }
}
