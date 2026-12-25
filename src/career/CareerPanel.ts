import './CareerPanel.css';
import { formatLapTime } from '../racing/LapTimer';
import type { CarId } from '../physics/carSpecs';
import { CATEGORIES, FUTURE_CATEGORIES, type CareerEvent, type Category, type CategoryId } from './careerData';
import type { CareerProgress } from './CareerProgress';

// As telas da carreira, à esquerda, com o carro da categoria à mostra ao lado:
// primeiro as categorias; dentro de uma, as abas Provas, Garagem e Melhorias.

/** Emblemas originais, em SVG. */
const EMBLEMS: Record<CategoryId, string> = {
  novatos: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 42 10v14c0 11-8 18-18 21C14 42 6 35 6 24V10z" fill="#12171f" stroke="#c99b45" stroke-width="2.5"/>
    <path d="M27 11 16 26h7l-3 12 12-16h-7z" fill="#e4bd70"/></svg>`,
  gt3: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 42 10v14c0 11-8 18-18 21C14 42 6 35 6 24V10z" fill="#12171f" stroke="#f4f6fa" stroke-width="2.5"/>
    <path d="M12 17h24M14 24h20M17 31h14" stroke="#e4bd70" stroke-width="3.5" stroke-linecap="round"/></svg>`,
};

/** O que é preciso para abrir a próxima prova. */
export const unlockHint = ({ unlock }: Category) => `Chegue ${unlock > 2 ? `entre os ${unlock} primeiros` : 'em 1º ou 2º'} para abrir a próxima prova.`;

const TABS = [['events', 'Provas'], ['garage', 'Garagem'], ['upgrades', 'Melhorias']] as const;
type Tab = (typeof TABS)[number][0];

export interface CareerActions {
  race(category: Category, event: CareerEvent): void;
  /** O carro escolhido aparece na pista, ao lado do menu. */
  preview(car: CarId): void;
  back(): void;
}

export class CareerPanel {
  private readonly overlay = document.createElement('div');
  private readonly card: HTMLElement;
  private category: Category | null = null;
  private tab: Tab = 'events';
  private chosen: CareerEvent | null = null;

  constructor(
    private readonly parent: HTMLElement,
    private readonly progress: CareerProgress,
    /** Seletor de cor do carro, para a garagem. */
    private readonly colours: HTMLElement,
    private readonly actions: CareerActions,
  ) {
    // `race-setup` traz o fundo e os botões da tela "Configurar corrida".
    this.overlay.className = 'race-setup career';
    this.overlay.hidden = true;
    this.overlay.innerHTML = '<section class="setup-card" role="dialog" aria-modal="true" aria-label="Carreira"></section>';
    this.card = this.overlay.querySelector('section')!;
    this.card.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-do]');
      if (button) this.press(button.dataset.do!, button.dataset.id ?? '');
    });
    parent.append(this.overlay);
  }

  get isOpen() {
    return !this.overlay.hidden;
  }

  /** Abre nas categorias ou, na volta de uma corrida, nas provas da categoria. */
  open(category: Category | null = null) {
    this.overlay.hidden = false;
    this.parent.classList.add('is-race-setup');
    this.preview(category ?? CATEGORIES.find(({ id }) => id === this.progress.category)!);
    this.enter(category);
  }

  close() {
    if (!this.isOpen) return;
    this.overlay.hidden = true;
    this.parent.classList.remove('is-race-setup');
  }

  /** O botão principal da tela, para quem usa o controle. */
  confirm() {
    if (!this.category) this.press('category', this.progress.category);
    else if (this.tab !== 'events') this.press('tab', 'events');
    else this.press('race', '');
  }

  private preview(category: Category) {
    this.actions.preview(this.progress.carOf(category).id);
  }

  private enter(category: Category | null) {
    this.category = category;
    this.tab = 'events';
    // Já deixa marcada a próxima prova a vencer.
    const open = category?.events.filter((event) => this.progress.isOpen(category, event)) ?? [];
    this.chosen = open.find((event) => !this.progress.isDone(category!, event)) ?? open[open.length - 1] ?? null;
    this.draw();
  }

  private press(action: string, id: string) {
    if (action === 'category') {
      const category = CATEGORIES.find((other) => other.id === id)!;
      this.progress.category = category.id;
      this.preview(category);
      this.enter(category);
    } else if (action === 'tab') {
      this.tab = id as Tab;
      this.draw();
    } else if (action === 'car') {
      this.progress.chooseCar(this.category!, id as CarId);
      this.preview(this.category!);
      this.draw();
    } else if (action === 'event') {
      this.chosen = this.category!.events.find((event) => event.id === id)!;
      this.draw();
    } else if (action === 'race') {
      if (this.category && this.chosen) this.actions.race(this.category, this.chosen);
    } else if (this.category) {
      this.enter(null);
    } else {
      this.close();
      this.actions.back();
    }
  }

  private draw() {
    const { category } = this;
    const before = this.card.querySelector('.career-body')?.scrollTop ?? 0, sameList = this.card.dataset.tab === this.tab;
    this.card.innerHTML = category ? this.categoryScreen(category) : this.categoriesScreen();
    this.card.querySelector('[data-colours]')?.append(this.colours);
    // Escolher um carro no fim da lista não a leva de volta ao começo.
    this.card.dataset.tab = this.tab;
    if (sameList) this.card.querySelector('.career-body')!.scrollTop = before;
    this.card.querySelector('[data-do="car"][aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  private doneCount(category: Category) {
    return category.events.filter((event) => this.progress.isDone(category, event)).length;
  }

  private categoriesScreen() {
    const open = CATEGORIES.map((category) => `<button type="button" class="career-category" data-do="category" data-id="${category.id}">
        ${EMBLEMS[category.id]}<span><strong>${category.name}</strong><small>${category.about}</small></span>
        <em>${this.doneCount(category)}/${category.events.length}</em></button>`).join('');
    const future = FUTURE_CATEGORIES.map((name) => `<div class="career-future"><strong>${name}</strong><small>Em breve</small></div>`).join('');
    return `<h2>Carreira</h2><div class="career-body">${open}<div class="career-futures">${future}</div></div>
      <div class="setup-actions"><button type="button" data-do="back">VOLTAR</button></div>`;
  }

  private categoryScreen(category: Category) {
    const tabs = TABS.map(([id, label]) => `<button type="button" data-do="tab" data-id="${id}" aria-pressed="${id === this.tab}">${label}</button>`).join('');
    const body = this.tab === 'events' ? this.eventList(category) : this.tab === 'garage' ? this.garage(category)
      : `<div class="career-note"><strong>Em breve</strong><p>Aqui você vai poder melhorar motor, freios e pneus do seu carro. Por enquanto, ele corre como saiu da oficina.</p></div>`;
    return `<h2>${category.name}</h2><div class="career-tabs" role="group" aria-label="Telas da categoria">${tabs}</div>
      ${this.tab === 'garage' ? '<div class="career-colours"><span>Cor</span><div data-colours></div></div>' : ''}
      <div class="career-body">${body}</div>
      <div class="setup-actions"><button type="button" data-do="back">VOLTAR</button>
        ${this.tab === 'events' ? '<button type="button" class="setup-go" data-do="race">LARGAR</button>' : ''}</div>`;
  }

  private eventList(category: Category) {
    const rows = category.events.map((event, i) => {
      const open = this.progress.isOpen(category, event), result = this.progress.resultOf(event);
      const state = !open ? 'Bloqueada' : result ? `${result.position}º · ${formatLapTime(result.timeMs)}` : 'Aberta';
      return `<button type="button" class="career-event" data-do="event" data-id="${event.id}" aria-pressed="${event === this.chosen}" ${open ? '' : 'disabled'}>
        <b>${i + 1}</b><span><strong>${event.name}</strong><small>${event.laps} voltas · ${event.about} · ${event.rain ? 'Chuva' : 'Seco'}</small></span>
        <em>${state}</em></button>`;
    }).join('');
    return `${rows}<p class="career-hint">Interlagos, de ${this.progress.carOf(category).name}, ${category.against}. ${unlockHint(category)}</p>`;
  }

  private garage(category: Category) {
    const chosen = this.progress.carOf(category);
    const rows = category.cars.map((car) => `<button type="button" class="career-event" data-do="car" data-id="${car.id}" aria-pressed="${car === chosen}">
        <span><strong>${car.name}</strong><small>${car.about}</small>${car === chosen ? `<small>${car.style}</small>` : ''}</span><em>${car === chosen ? 'Escolhido' : ''}</em></button>`).join('');
    return rows;
  }
}
