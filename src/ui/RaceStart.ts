import './RaceStart.css';
import { icon } from './icons';
import { ModeRow, type Mode } from './ModeRow';

// O começo da corrida: menu de abertura e luzes de largada. As cinco luzes
// vermelhas acendem uma a uma e, depois de uma espera que muda a cada vez,
// apagam juntas: é a largada.

const LIGHTS = 5;
const SECONDS_PER_LIGHT = 1;
/** Espera com todas acesas: sorteada, para não dar para adivinhar. */
const HOLD = { min: 0.6, max: 2.4 };
/** As luzes apagadas ainda ficam na tela por este tempo. */
const FADE_SECONDS = 1;

/** Largada combinada entre aparelhos: `at` é a hora da contagem, em `performance.now()`. */
export interface StartSignal {
  at: number;
  hold: number;
  /** Voltas escolhidas por quem criou a sala; 0 é treino livre. */
  laps: number;
  /** Corrida na chuva, também escolha de quem criou a sala. */
  wet: boolean;
  mode: RaceMode;
}

/** Corrida, com luzes de largada, ou tomada de tempo, com os carros já embalados. */
export type RaceMode = 'race' | 'trial';

export const drawHold = () => HOLD.min + Math.random() * (HOLD.max - HOLD.min);

/** Quando as luzes apagam em uma largada combinada, em `performance.now()`. */
export const lightsOutAt = ({ at, hold }: StartSignal) => at + (LIGHTS * SECONDS_PER_LIGHT + hold) * 1000;

export interface RaceStartActions {
  /** Botão de começar. */
  start(): void;
  /** Só com corrida online disponível: abre a sala. */
  online?(): void;
  /** Modo carreira, quando o carro permite. */
  career?(): void;
  /** Tomada de tempo, quando o carro permite. */
  trial?(): void;
  /** Escolher o carro da corrida rápida. */
  garage?(): void;
  /** Põe os carros no grid. */
  prepare(): void;
  /** As luzes apagaram. */
  go(): void;
  openSettings(): void;
}

export class RaceStart {
  private readonly menu = document.createElement('div');
  /** Os modos do menu, em fila. */
  readonly row: ModeRow;
  private readonly lights = document.createElement('div');
  private phase: 'menu' | 'lights' | 'racing' = 'menu';
  private clock = 0;
  private hold = HOLD.min;
  private signal: StartSignal | null = null;

  constructor(private readonly parent: HTMLElement, private readonly actions: RaceStartActions) {
    this.menu.className = 'start-menu';
    this.menu.innerHTML = `<h2>Racing <span>Lab</span><small>v${__APP_VERSION__}</small></h2>
      <div class="start-corner">
        <button type="button" class="start-car" hidden aria-label="Escolher carro"><b></b><svg viewBox="0 0 9 14" aria-hidden="true"><path d="M1.500 1.500L7 7l-5.500 5.500" fill="none" stroke="currentColor" stroke-width="2.200"/></svg></button>
        <button type="button" class="start-settings" aria-label="Configurações">${icon('gear')}</button>
      </div>
      <button type="button" class="lobby-go start-race"></button>`;
    const modes: Mode[] = [{ id: 'race', label: 'Correr', button: 'LARGAR', act: () => actions.start() }];
    if (actions.career) modes.push({ id: 'career', label: 'Carreira', button: 'CONTINUAR', act: () => actions.career!() });
    if (actions.trial) modes.push({ id: 'trial', label: 'Volta rápida', button: 'LARGAR', act: () => actions.trial!() });
    if (actions.online) modes.push({ id: 'online', label: 'Amigos', button: 'ENTRAR', act: () => actions.online!() });
    this.row = new ModeRow(this.menu, modes, () => this.showMode());
    this.menu.append(this.row.element);
    this.menu.querySelector('.start-race')!.addEventListener('click', () => this.row.mode.act());
    this.menu.querySelector('.start-car')!.addEventListener('click', () => this.actions.garage?.());
    this.menu.querySelector('.start-settings')!.addEventListener('click', () => this.actions.openSettings());
    this.showMode();
    this.lights.className = 'start-lights';
    this.lights.hidden = true;
    this.lights.setAttribute('aria-hidden', 'true');
    this.lights.innerHTML = '<i></i>'.repeat(LIGHTS);
    parent.classList.add('is-start-menu');
    parent.append(this.menu, this.lights);
    this.row.measure();
  }

  /** O carro que vai correr no modo marcado, no canto do menu. */
  showCar(name: string) {
    const button = this.menu.querySelector<HTMLElement>('.start-car')!;
    button.hidden = false;
    const label = button.querySelector('b')!;
    if (label.textContent !== name) label.textContent = name;
  }

  private showMode() {
    const { id, button } = this.row.mode;
    this.menu.dataset.mode = id;
    this.menu.querySelector('.start-race')!.textContent = button;
  }

  /** Acrescenta um cartão ao menu de abertura. */
  add(element: HTMLElement) {
    this.menu.append(element);
  }

  get inMenu() {
    return this.phase === 'menu';
  }

  /** Antes da largada os carros ficam freados no grid. */
  get held() {
    return this.phase !== 'racing';
  }

  /** Volta ao menu de abertura. */
  showMenu() {
    this.phase = 'menu';
    this.menu.hidden = false;
    this.lights.hidden = true;
    this.parent.classList.add('is-start-menu');
    this.row.measure();
  }

  /** Carros no grid e luzes desde o começo; serve também para reiniciar. */
  begin(signal: StartSignal | null = null) {
    this.phase = 'lights';
    this.clock = 0;
    this.signal = signal;
    this.hold = signal?.hold ?? drawHold();
    this.menu.hidden = true;
    this.parent.classList.remove('is-start-menu');
    this.lights.hidden = false;
    this.show(0);
    this.actions.prepare();
  }

  /** Vai para a pista sem grid nem luzes. */
  roll() {
    this.phase = 'racing';
    this.menu.hidden = true;
    this.lights.hidden = true;
    this.parent.classList.remove('is-start-menu');
  }

  /** Chame só com o jogo andando: pausado, a contagem espera. */
  update(delta: number) {
    if (this.phase === 'menu' || this.lights.hidden) return;
    this.clock += delta;
    if (this.phase === 'lights' && this.signal) this.clock = (performance.now() - this.signal.at) / 1000;
    if (this.phase === 'racing') {
      if (this.clock > FADE_SECONDS) this.lights.hidden = true;
      return;
    }
    if (this.clock < LIGHTS * SECONDS_PER_LIGHT + this.hold) {
      this.show(Math.max(0, Math.min(LIGHTS, Math.floor(this.clock / SECONDS_PER_LIGHT))));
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
