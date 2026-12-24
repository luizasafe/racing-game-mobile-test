import './TimeTrialPanel.css';
import { formatLapTime } from '../racing/LapTimer';
import type { TrialHistory } from '../racing/trialHistory';

// O que a tomada de tempo mostra: os avisos no alto da pista e, no menu de
// abertura, o histórico das voltas.

/** Voltas antigas listadas embaixo da última. */
const LISTED = 4;

export const seconds = (ms: number) => (Math.abs(ms) / 1000).toFixed(3).replace('.', ',');

export class TimeTrialPanel {
  /** Cartão do menu de abertura. */
  readonly card = document.createElement('section');
  private readonly banner = document.createElement('div');
  private readonly big: HTMLElement;
  private readonly small: HTMLElement;
  private hideTimer = 0;

  constructor(parent: HTMLElement, private readonly history: TrialHistory) {
    this.banner.className = 'trial-banner';
    this.banner.hidden = true;
    this.banner.setAttribute('role', 'status');
    this.banner.innerHTML = '<strong></strong><span></span>';
    this.big = this.banner.querySelector('strong')!;
    this.small = this.banner.querySelector('span')!;
    parent.append(this.banner);
    this.card.className = 'trial-history';
    this.card.setAttribute('aria-label', 'Histórico da tomada de tempo');
    this.refresh();
  }

  /** Aviso no alto da tela; com `forSeconds`, some sozinho. */
  announce(big: string, small: string, forSeconds = 0) {
    clearTimeout(this.hideTimer);
    this.big.textContent = big;
    this.small.textContent = small;
    this.banner.hidden = false;
    if (forSeconds) this.hideTimer = window.setTimeout(() => this.quiet(), forSeconds * 1000);
  }

  quiet() {
    clearTimeout(this.hideTimer);
    this.banner.hidden = true;
  }

  /** Redesenha o histórico; sem nenhuma volta, ele nem aparece. */
  refresh() {
    const [last, ...older] = this.history.recent;
    this.card.hidden = !last;
    if (!last) return;
    const weather = (wet: boolean) => (wet ? ' · chuva' : '');
    const line = (name: string, value: string, className = '') => {
      const row = document.createElement('div'), label = document.createElement('span'), time = document.createElement('strong');
      row.className = className;
      label.textContent = name;
      time.textContent = value;
      row.append(label, time);
      return row;
    };
    const title = document.createElement('h3');
    title.textContent = 'TOMADA DE TEMPO';
    const rows = [title, line(`Última volta${weather(last.wet)}`, formatLapTime(last.ms), 'trial-last')];
    if (last.friendMs !== undefined) rows.push(line('Amigo na mesma tomada', formatLapTime(last.friendMs), 'trial-friend'));
    rows.push(line(`Melhor${weather(last.wet)}`, formatLapTime(this.history.bestMs(last.wet)), 'trial-best'));
    for (const lap of older.slice(0, LISTED)) {
      const when = new Date(lap.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      rows.push(line(`${when.replace(',', '')}${weather(lap.wet)}`, formatLapTime(lap.ms)));
    }
    this.card.replaceChildren(...rows);
  }
}
