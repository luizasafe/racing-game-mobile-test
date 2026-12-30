import './SetupScreen.css';
import { SETUP, STANDARD, tunedCar, type SetupKey } from '../physics/carSetup';
import { CARS, isGt3, type CarId } from '../physics/carSpecs';
import { TRACK_CONFIGS, type TrackId } from '../tracks/trackConfigs';
import type { CareerProgress } from './CareerProgress';

// O acerto do carro no Campeonato GT3: a aba da carreira e, na classificação, a janela do box.
// Cada pista guarda o seu; o carro muda na próxima ida à pista (`lineUp`, em `main.ts`).

/** O que a pista pede, medido em voltas simuladas com cada nível. */
const HINTS: Record<TrackId, string> = {
  interlagos: 'O miolo lento pede marchas curtas. Asa alta ajuda um pouco; asa baixa facilita passar nas retas.',
  monza: 'Retas longas: asa baixa e marchas longas rendem bem mais que o padrão.',
  nurburgring: 'Muitas curvas lentas e médias: asa alta, marchas curtas e suspensão macia.',
  spa: 'Curvas muito rápidas: asa alta e suspensão rígida. Nas subidas, marchas longas.',
};

/** As linhas do acerto, com o que cada escolha ganha e perde. */
export function setupRows(progress: CareerProgress, track: TrackId, car: CarId) {
  const setup = progress.setupOf(track);
  const rows = SETUP.map(({ key, label, levels }) => {
    const { gain, loss } = levels[setup[key]];
    return `<div class="tune-row"><b>${label}</b><div role="group" aria-label="${label}">${levels.map(({ name }, i) => (
      `<button type="button" data-do="tune" data-id="${key}:${i}" aria-pressed="${setup[key] === i}">${name}</button>`)).join('')}</div>
      <p>${gain ? `<i>+</i> ${gain}<br><u>−</u> ${loss}` : 'Padrão do carro'}</p></div>`;
  }).join('');
  const top = isGt3(car) ? tunedCar(car, setup).spec.topSpeed - CARS[car].spec.topSpeed : 0;
  const change = Math.round(top), standard = SETUP.every(({ key }) => setup[key] === STANDARD[key]);
  return `<div class="tune-rows">${rows}</div>
    <aside class="tune-side"><strong>${TRACK_CONFIGS[track].name}</strong><p>${HINTS[track]}</p>
      <p class="tune-top"><span>Velocidade máxima</span><b>${change ? `${change > 0 ? '+' : '−'}${Math.abs(change)} km/h` : 'padrão'}</b></p>
      <button type="button" data-do="tune-reset" ${standard ? 'disabled' : ''}>VOLTAR AO PADRÃO</button></aside>`;
}

/** Trata os botões das linhas; `false` se o botão não é delas. */
export function pressSetup(progress: CareerProgress, track: TrackId, action: string, id: string) {
  if (action === 'tune-reset') progress.setSetup(track, { ...STANDARD });
  else if (action === 'tune') {
    const [key, level] = id.split(':');
    progress.setSetup(track, { ...progress.setupOf(track), [key as SetupKey]: Number(level) });
  } else return false;
  return true;
}

/** A janela do acerto por cima do box da classificação. */
export class SetupWindow {
  readonly element = document.createElement('div');
  private track: TrackId = 'interlagos';
  private car: CarId = 'gt3';

  constructor(parent: HTMLElement, private readonly progress: CareerProgress) {
    this.element.className = 'race-setup career is-season tune-window';
    this.element.hidden = true;
    this.element.innerHTML = '<section class="setup-card" role="dialog" aria-modal="true" aria-label="Acerto do carro"></section>';
    this.element.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-do]');
      if (!button) return;
      if (pressSetup(progress, this.track, button.dataset.do!, button.dataset.id ?? '')) this.draw();
      else this.close();
    });
    parent.append(this.element);
  }

  get isOpen() {
    return !this.element.hidden;
  }

  open(track: TrackId, car: CarId) {
    this.track = track;
    this.car = car;
    this.element.hidden = false;
    this.draw();
  }

  close() {
    this.element.hidden = true;
  }

  private draw() {
    this.element.firstElementChild!.innerHTML = `<header class="season-head"><h2>Acerto do carro</h2></header>
      <div class="career-body tune">${setupRows(this.progress, this.track, this.car)}</div>
      <div class="setup-actions"><p class="career-hint">Vale a partir da próxima saída do box.</p><button type="button" class="setup-go" data-do="close">PRONTO</button></div>`;
  }
}
