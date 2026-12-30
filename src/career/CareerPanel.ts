import './CareerPanel.css';
import { formatLapTime } from '../racing/LapTimer';
import type { CarId } from '../physics/carSpecs';
import { CATEGORIES, FUTURE_CATEGORIES, type CareerEvent, type Category, type CategoryId } from './careerData';
import type { CareerProgress } from './CareerProgress';
import { pilotTeam } from '../racing/RivalPack';
import { icon } from '../ui/icons';
import type { Team } from '../vehicles/gt3Livery';
import { PLAYER, POINTS } from './championship';

// As telas da carreira, à esquerda, com o carro da categoria à mostra ao lado:
// primeiro as categorias; dentro de uma, as abas Provas, Garagem e Melhorias. No GT3 há
// também o Campeonato, que ocupa a tela toda: corridas de um lado, classificação do outro.

/** Emblemas originais, em SVG. */
const EMBLEMS: Record<CategoryId, string> = {
  novatos: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 42 10v14c0 11-8 18-18 21C14 42 6 35 6 24V10z" fill="#12171f" stroke="#ff6a2b" stroke-width="2.5"/>
    <path d="M27 11 16 26h7l-3 12 12-16h-7z" fill="#ff8a4d"/></svg>`,
  gt3: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 42 10v14c0 11-8 18-18 21C14 42 6 35 6 24V10z" fill="#12171f" stroke="#f4f6fa" stroke-width="2.5"/>
    <path d="M12 17h24M14 24h20M17 31h14" stroke="#ff8a4d" stroke-width="3.5" stroke-linecap="round"/></svg>`,
};

/** O que é preciso para abrir a próxima prova. */
export const unlockHint = ({ unlock }: Category) => `Chegue ${unlock > 2 ? `entre os ${unlock} primeiros` : 'em 1º ou 2º'} para abrir a próxima prova.`;

/** Troféu do campeão, para a tela do campeonato e a lista de categorias. */
const TROPHY = `<svg class="trophy" viewBox="0 0 96 112" aria-hidden="true">
  <defs><linearGradient id="trophy-gold" x1="0" x2="1"><stop offset="0" stop-color="#8f5a17"/><stop offset=".28" stop-color="#ffe9ad"/><stop offset=".5" stop-color="#e2a53c"/><stop offset=".78" stop-color="#ffd37a"/><stop offset="1" stop-color="#7d4a10"/></linearGradient></defs>
  <path d="M25 17H9c0 20 7 32 22 35M71 17h16c0 20-7 32-22 35" fill="none" stroke="url(#trophy-gold)" stroke-width="6" stroke-linecap="round"/>
  <path d="M21 7h54c0 31-6 51-22 57v13h-10V64C27 58 21 38 21 7z" fill="url(#trophy-gold)"/>
  <path d="M18 4h60v7H18z" fill="#ffe3a0"/><path d="M34 77h28l5 10H29z" fill="url(#trophy-gold)"/>
  <path d="M23 87h50v18H23z" fill="#14171c" stroke="#e2a53c" stroke-width="2"/><path d="M34 96h28" stroke="#ff8a4d" stroke-width="3" stroke-linecap="round"/>
  <path d="m48 20 4.2 8.5 9.4 1.4-6.8 6.6 1.6 9.3-8.4-4.4-8.4 4.4 1.6-9.3-6.8-6.6 9.4-1.4z" fill="#7d4a10" opacity=".7"/></svg>`;

const TABS = [['season', 'Campeonato'], ['events', 'Provas'], ['garage', 'Garagem'], ['upgrades', 'Melhorias']] as const;
type Tab = (typeof TABS)[number][0];
const tabsOf = (category: Category) => TABS.filter(([id]) => id !== 'season' || category.championship);
/** A aba em que uma categoria abre: o campeonato, onde há um. */
const firstTab = (category: Category | null): Tab => (category?.championship ? 'season' : 'events');

export interface CareerActions {
  race(category: Category, event: CareerEvent): void;
  /** Opcional: pulse no mapa neon ao selecionar prova. */
  onSelect?(): void;
  /** O carro escolhido aparece na pista, ao lado do menu. */
  preview(car: CarId): void;
  back(): void;
  /** Cor e número do carro do jogador, para a classificação. */
  team(car: CarId): Team;
  /** Pontos do traçado da pista ("x,z x,z …"), para o desenho na próxima prova. */
  outline: string;
}

/** A moldura do desenho da pista, com uma folga para o traço. */
function mapBox(outline: string) {
  const points = outline.split(' ').map((point) => point.split(',').map(Number));
  const xs = points.map(([x]) => x), zs = points.map(([, z]) => z);
  const left = Math.min(...xs), top = Math.min(...zs), width = Math.max(...xs) - left, height = Math.max(...zs) - top;
  const pad = Math.max(width, height) * 0.05;
  return `${left - pad} ${top - pad} ${width + 2 * pad} ${height + 2 * pad}`;
}

export class CareerPanel {
  private readonly overlay = document.createElement('div');
  private readonly card: HTMLElement;
  private category: Category | null = null;
  private tab: Tab = 'events';
  /** A última aba de corrida: CONTINUAR, na garagem e nas melhorias, volta para ela. */
  private raceTab: 'events' | 'season' = 'events';
  private chosen: CareerEvent | null = null;
  /** Apertou RECOMEÇAR uma vez; o segundo toque apaga o campeonato em andamento. */
  private sure = false;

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

  /** Abre direto no campeonato ou, na volta de uma corrida, na aba de onde ela saiu. VOLTAR leva às categorias. */
  open(category: Category | null = null, tab?: Tab) {
    this.overlay.hidden = false;
    this.parent.classList.add('is-race-setup');
    const shown = category ?? CATEGORIES.find(({ championship }) => championship)!;
    this.progress.category = shown.id;
    this.preview(shown);
    this.enter(shown, tab);
  }

  close() {
    if (!this.isOpen) return;
    this.overlay.hidden = true;
    this.parent.classList.remove('is-race-setup');
  }

  /** L1/R1 no controle: aba ao lado, dando a volta. `false` fora de uma categoria. */
  stepTab(step: -1 | 1) {
    if (!this.category) return false;
    const tabs = tabsOf(this.category);
    const index = tabs.findIndex(([id]) => id === this.tab);
    this.press('tab', tabs[(index + step + tabs.length) % tabs.length]![0]);
    return true;
  }

  /** O botão principal da tela, para quem usa o controle. */
  confirm() {
    if (!this.category) this.press('category', this.progress.category);
    else if (this.tab === 'season') this.press(this.race ? 'race' : this.progress.isSeasonOpen(this.category) ? 'new' : 'tab', 'events');
    else if (this.tab !== 'events') this.press('tab', this.raceTab);
    else this.press('race', '');
  }

  private preview(category: Category) {
    this.actions.preview(this.progress.carOf(category).id);
  }

  /** A corrida que LARGAR começa na aba aberta. */
  private get race() {
    if (!this.category || this.tab !== 'season') return this.chosen;
    return this.progress.isSeasonOpen(this.category) ? this.progress.nextRace(this.category) : null;
  }

  private enter(category: Category | null, tab: Tab = firstTab(category)) {
    this.category = category;
    this.tab = tab;
    this.sure = false;
    // Já deixa marcada a próxima prova a vencer.
    const open = category?.events.filter((event) => this.progress.isOpen(category, event)) ?? [];
    this.chosen = open.find((event) => !this.progress.isDone(category!, event)) ?? open[open.length - 1] ?? null;
    this.draw();
  }

  private press(action: string, id: string) {
    const sure = this.sure;
    this.sure = false;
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
      this.actions.onSelect?.();
      this.draw();
    } else if (action === 'race') {
      if (this.category && this.race) this.actions.race(this.category, this.race);
    } else if (action === 'new') {
      // Com o campeonato já terminado não há o que perder: começa direto.
      if (sure || !this.progress.nextRace(this.category!)) this.progress.newSeason(this.category!);
      else this.sure = true;
      this.draw();
    } else if (this.category) {
      this.enter(null);
    } else {
      this.actions.back();
    }
  }

  private draw() {
    const { category } = this;
    const before = this.card.querySelector('.career-body')?.scrollTop ?? 0, sameList = this.card.dataset.tab === this.tab;
    if (this.tab === 'events' || this.tab === 'season') this.raceTab = this.tab;
    this.overlay.classList.toggle('is-season', !!category && this.tab === 'season');
    this.card.innerHTML = category ? this.categoryScreen(category) : this.categoriesScreen();
    this.card.querySelector('[data-colours]')?.append(this.colours);
    // Escolher um carro no fim da lista não a leva de volta ao começo.
    this.card.dataset.tab = this.tab;
    this.card.classList.toggle('is-entering', !sameList);
    if (sameList) this.card.querySelector('.career-body')!.scrollTop = before;
    this.card.querySelector('[data-do="car"][aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  private doneCount(category: Category) {
    return category.events.filter((event) => this.progress.isDone(category, event)).length;
  }

  private categoriesScreen() {
    const open = CATEGORIES.map((category) => `<button type="button" class="career-category" data-do="category" data-id="${category.id}">
        ${EMBLEMS[category.id]}<span><strong>${category.name}</strong><small>${category.about}</small></span>
        ${this.progress.seasonOf(category).titles ? TROPHY : ''}<em>${this.doneCount(category)}/${category.events.length}</em></button>`).join('');
    const future = FUTURE_CATEGORIES.map((name) => `<div class="career-future"><strong>${name}</strong><small>Em breve</small></div>`).join('');
    const last = CATEGORIES.find(({ id }) => id === this.progress.category)!;
    return `<h2>Carreira</h2><div class="career-body">${open}<div class="career-futures">${future}</div></div>
      <div class="setup-actions"><button type="button" data-do="back">VOLTAR</button>
        <button type="button" class="setup-go" data-do="category" data-id="${last.id}">CONTINUAR · ${last.name}</button></div>`;
  }

  /** Toda tela da carreira tem um botão para seguir em frente; onde não se larga, ele leva às corridas. */
  private continueButton(tab: Tab) {
    return `<button type="button" class="setup-go" data-do="tab" data-id="${tab}">CONTINUAR</button>`;
  }

  private categoryScreen(category: Category) {
    // Os nomes dos botões de cima do controle só aparecem com ele no comando.
    const tabs = `<i class="pad-hint is-left" aria-hidden="true"></i>${tabsOf(category).map(([id, label]) => `<button type="button" data-do="tab" data-id="${id}" aria-pressed="${id === this.tab}">${label}</button>`).join('')}<i class="pad-hint is-right" aria-hidden="true"></i>`;
    if (this.tab === 'season') return this.seasonScreen(category, tabs);
    const body = this.tab === 'events' ? this.eventList(category) : this.tab === 'garage' ? this.garage(category)
      : `<div class="career-note"><strong>Em breve</strong><p>Aqui você vai poder melhorar motor, freios e pneus do seu carro. Por enquanto, ele corre como saiu da oficina.</p></div>`;
    return `<h2>${category.name}</h2><div class="career-tabs" role="group" aria-label="Telas da categoria">${tabs}</div>
      ${this.tab === 'garage' ? '<div class="career-colours"><div data-colours></div></div>' : ''}
      <div class="career-body">${body}</div>
      <div class="setup-actions"><button type="button" data-do="back">VOLTAR</button>
        ${this.tab === 'events' ? '<button type="button" class="setup-go" data-do="race">LARGAR</button>' : this.continueButton(this.raceTab)}</div>`;
  }

  private seasonScreen(category: Category, tabs: string) {
    const { progress } = this, { races, name } = category.championship!, { rounds, titles } = progress.seasonOf(category);
    const open = progress.isSeasonOpen(category), next = progress.nextRace(category), standings = progress.standings(category);
    const place = standings.findIndex((entry) => entry.name === PLAYER) + 1;
    const cards = races.map((race, i) => this.raceCard(race, i, races.length, rounds[i], open && race === next)).join('');
    const won = titles === 1 ? 'Você já tem 1 troféu.' : titles ? `Você já tem ${titles} troféus.` : 'O campeão leva o troféu.';
    const end = place === 1 ? `<div class="season-end">${TROPHY}<span><strong>Campeão!</strong><small>${name} · ${standings[0].points} pontos</small></span></div>`
      : `<div class="season-end"><span><strong>Fim: ${place}º lugar</strong><small>O título ficou com ${standings[0].name}.</small></span></div>`;
    const note = !open ? `Conclua a prova ${category.events[category.events.length - 1].name} para abrir.` : `Saia quando quiser: fica guardado. ${won}`;
    // Só há pódio e diferença depois da primeira corrida.
    const started = rounds.length > 0, leader = standings[0].points;
    const mine = this.actions.team(progress.carOf(category).id);
    const rows = standings.map(({ name: who, points }, i) => {
      const you = who === PLAYER, medal = started && i < 3 ? ` is-p${i + 1}` : '';
      const results = races.map((_, r) => {
        const finish = (rounds[r]?.indexOf(who) ?? -1) + 1;
        return `<td class="round${finish && finish <= 3 ? ` is-p${finish}` : ''}">${finish || '–'}</td>`;
      }).join('');
      const car = you ? mine : pilotTeam(who)!;
      return `<tr class="${you ? 'is-you' : ''}"><td class="pos"><b class="${medal.trim()}">${i + 1}</b></td>
        <th scope="row">${who}</th>
        <td class="number"><i style="--base:${car.base};--accent-car:${car.accent}"></i>${car.number}</td>${results}<td class="points">${points}</td>
        <td class="gap">${!started ? '–' : i === 0 ? 'Líder' : points === leader ? '0' : `−${leader - points}`}</td></tr>`;
    }).join('');
    const head = `<tr><th scope="col">Pos</th><th scope="col">Piloto</th><th scope="col">Carro</th>${races.map((race, i) => `<th scope="col" class="round" title="${race.name}">${i + 1}ª</th>`).join('')}<th scope="col">Pts</th><th scope="col" class="gap">Dif.</th></tr>`;
    // RECOMEÇAR fica antes e longe do botão principal, que é sempre o do canto.
    const fresh = !next ? '<button type="button" class="setup-go" data-do="new">NOVO CAMPEONATO</button>'
      : `${rounds.length ? `<button type="button" class="season-reset" data-do="new">${this.sure ? 'APAGAR OS PONTOS?' : 'RECOMEÇAR'}</button>` : ''}
        ${open ? '<button type="button" class="setup-go" data-do="race">LARGAR</button>' : this.continueButton('events')}`;
    return `<header class="season-head">${EMBLEMS[category.id]}<h2>${category.name}</h2>
        <div class="career-tabs" role="group" aria-label="Telas da categoria">${tabs}</div>${this.timeline(races, rounds.length)}</header>
      <div class="career-body season"><div class="season-races">${next ? '' : end}${cards}</div>
        <section class="season-table" aria-label="Classificação"><h3>Classificação<small>${this.situation(standings, rounds.length, !next)}</small></h3>
          <table class="standings"><thead>${head}</thead><tbody>${rows}</tbody></table></section></div>
      <div class="setup-actions"><button type="button" data-do="back">VOLTAR</button><p class="career-hint">${note}</p>${fresh}</div>`;
  }

  /** Uma corrida do campeonato: já feita, a próxima ou ainda fechada. */
  private raceCard(race: CareerEvent, i: number, total: number, order: string[] | undefined, next: boolean) {
    const finish = (order?.indexOf(PLAYER) ?? -1) + 1, final = i === total - 1;
    const state = finish ? 'is-done' : next ? 'is-next' : 'is-later';
    const tag = finish ? `<i class="season-tag">${icon('check')}Concluída</i>` : next ? '<i class="season-tag">Próxima prova</i>' : final ? '<i class="season-tag">Grande final</i>' : '';
    const side = finish ? `<em>${finish}º · +${POINTS[finish - 1]} pts</em>`
      : next ? `<svg class="season-map" viewBox="${mapBox(this.actions.outline)}" aria-hidden="true"><polygon points="${this.actions.outline}"/></svg>`
        : icon(final ? 'trophy' : 'lock');
    return `<div class="season-race ${state}${final ? ' is-final' : ''}" style="--i:${i}"><b>${String(i + 1).padStart(2, '0')}</b>
      <span>${next ? tag : ''}<strong>${race.name}</strong><small>${race.laps} voltas · ${icon(race.rain ? 'rain' : 'sun')}${race.rain ? 'Chuva' : 'Seco'}</small></span>
      <div class="season-side">${next ? '' : tag}${side}</div></div>`;
  }

  /** O avanço da temporada: uma bolinha por corrida e o troféu no fim. */
  private timeline(races: CareerEvent[], done: number) {
    const steps = races.map((race, i) => `<li class="${i < done ? 'is-done' : i === done ? 'is-next' : ''}" title="${race.name}">${i < done ? icon('check') : i + 1}</li>`).join('');
    return `<div class="season-line" aria-label="${done} de ${races.length} corridas"><span>${done} de ${races.length} corridas</span>
      <ol>${steps}<li class="is-cup${done === races.length ? ' is-done' : ''}">${icon('trophy')}</li></ol></div>`;
  }

  /** Onde o jogador está, em uma linha, no alto da classificação. */
  private situation(standings: { name: string; points: number }[], done: number, over: boolean) {
    if (!done) return 'Ninguém pontuou ainda';
    const place = standings.findIndex(({ name }) => name === PLAYER) + 1, mine = standings[place - 1].points;
    const unit = (points: number) => `${points} ${points === 1 ? 'pt' : 'pts'}`;
    if (place > 1) return `Você: <b>${place}º lugar</b> · <b>${unit(standings[0].points - mine)}</b> atrás do líder`;
    if (over) return 'Você: <b>campeão</b>';
    const ahead = mine - standings[1].points;
    return `Você: <b>líder</b> · ${ahead ? `<b>${unit(ahead)}</b> na frente` : 'empatado em pontos'}`;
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
