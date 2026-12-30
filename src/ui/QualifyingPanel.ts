import './QualifyingPanel.css';
import { formatLapTime } from '../racing/LapTimer';
import type { QualifyingResult } from '../racing/Qualifying';

// Faixa que avisa que é a classificação e o cartão com o grid depois de cada volta.

export class QualifyingPanel {
  private readonly banner = document.createElement('div');
  private readonly card = document.createElement('div');

  constructor(parent: HTMLElement, actions: { again(): void; race(): void }) {
    this.banner.className = 'quali-banner';
    this.banner.textContent = 'CLASSIFICAÇÃO · faça uma volta completa';
    this.card.className = 'quali-card';
    this.card.innerHTML = `<h3>GRID DE LARGADA</h3><ol></ol>
      <div><button type="button" data-again>MAIS UMA VOLTA</button><button type="button" data-race>IR PARA A CORRIDA</button></div>`;
    this.card.querySelector('[data-again]')!.addEventListener('click', () => { this.card.hidden = true; actions.again(); });
    this.card.querySelector('[data-race]')!.addEventListener('click', () => { this.hide(); actions.race(); });
    parent.append(this.banner, this.card);
    this.hide();
  }

  /** O cartão está na tela. */
  get open() {
    return !this.card.hidden;
  }

  show() {
    this.banner.hidden = false;
    this.card.hidden = true;
  }

  showResult({ grid }: QualifyingResult) {
    const list = this.card.querySelector('ol')!;
    // Grid cheio em duas colunas, para caber na altura do celular.
    this.card.classList.toggle('is-full', grid.length > 5);
    list.style.setProperty('--rows', String(Math.ceil(grid.length / 2)));
    list.replaceChildren(...grid.map(({ name, ms, you }) => {
      const item = document.createElement('li');
      item.textContent = `${name} · ${formatLapTime(ms)}`;
      item.classList.toggle('is-you', you);
      return item;
    }));
    this.card.hidden = false;
  }

  hide() {
    this.banner.hidden = true;
    this.card.hidden = true;
  }
}
