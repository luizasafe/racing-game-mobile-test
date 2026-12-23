import './RaceStart.css';

// O começo da corrida: menu de abertura e luzes de largada. As cinco luzes
// vermelhas acendem uma a uma e, depois de uma espera que muda a cada vez,
// apagam juntas: é a largada.

const LIGHTS = 5;
const SECONDS_PER_LIGHT = 1;
/** Espera com todas acesas: sorteada, para não dar para adivinhar. */
const HOLD = { min: 0.6, max: 2.4 };
/** As luzes apagadas ainda ficam na tela por este tempo. */
const FADE_SECONDS = 1;

export interface RaceStartActions {
  /** Põe os carros no grid. */
  prepare(): void;
  /** As luzes apagaram. */
  go(): void;
  openSettings(): void;
}

export class RaceStart {
  private readonly menu = document.createElement('div');
  private readonly lights = document.createElement('div');
  private phase: 'menu' | 'lights' | 'racing' = 'menu';
  private clock = 0;
  private hold = HOLD.min;

  constructor(private readonly parent: HTMLElement, private readonly actions: RaceStartActions) {
    this.menu.className = 'start-menu';
    this.menu.innerHTML = `<div class="start-card">
      <h2>Racing Lab</h2>
      <p>Interlagos</p>
      <button type="button" class="start-race">COMEÇAR CORRIDA</button>
      <button type="button" class="start-settings">OPÇÕES</button>
      <p class="start-pad-hint">No controle: A/✕ ou Start para começar.</p>
    </div>`;
    this.menu.querySelector('.start-race')!.addEventListener('click', () => this.begin());
    this.menu.querySelector('.start-settings')!.addEventListener('click', () => this.actions.openSettings());
    this.lights.className = 'start-lights';
    this.lights.hidden = true;
    this.lights.setAttribute('aria-hidden', 'true');
    this.lights.innerHTML = '<i></i>'.repeat(LIGHTS);
    parent.classList.add('is-start-menu');
    parent.append(this.menu, this.lights);
  }

  get inMenu() {
    return this.phase === 'menu';
  }

  /** Antes da largada os carros ficam freados no grid. */
  get held() {
    return this.phase !== 'racing';
  }

  /** Carros no grid e luzes desde o começo; serve também para reiniciar. */
  begin() {
    this.phase = 'lights';
    this.clock = 0;
    this.hold = HOLD.min + Math.random() * (HOLD.max - HOLD.min);
    this.menu.hidden = true;
    this.parent.classList.remove('is-start-menu');
    this.lights.hidden = false;
    this.show(0);
    this.actions.prepare();
  }

  /** Chame só com o jogo andando: pausado, a contagem espera. */
  update(delta: number) {
    if (this.phase === 'menu' || this.lights.hidden) return;
    this.clock += delta;
    if (this.phase === 'racing') {
      if (this.clock > FADE_SECONDS) this.lights.hidden = true;
      return;
    }
    if (this.clock < LIGHTS * SECONDS_PER_LIGHT + this.hold) {
      this.show(Math.min(LIGHTS, Math.floor(this.clock / SECONDS_PER_LIGHT)));
      return;
    }
    this.phase = 'racing';
    this.clock = 0;
    this.show(0);
    this.actions.go();
  }

  private show(lit: number) {
    [...this.lights.children].forEach((light, i) => light.classList.toggle('is-lit', i < lit));
  }
}
