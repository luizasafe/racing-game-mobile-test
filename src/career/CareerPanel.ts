import './CareerPanel.css';
import { formatLapTime } from '../racing/LapTimer';
import type { CarId } from '../physics/carSpecs';
import { CATEGORIES, FUTURE_CATEGORIES, type CareerEvent, type Category, type CategoryId } from './careerData';
import { TIME_OPTIONS, WEATHER_OPTIONS, type CareerProgress } from './CareerProgress';
import type { TrackId } from '../tracks/trackConfigs';
import { TRACK_CONFIGS } from '../tracks/trackConfigs';
import { TEAMS, teamLivery, teamOfPilot } from '../racing/teams';
import { icon } from '../ui/icons';
import { PLAYER, pointsFor } from './championship';
import { pressSetup, setupRows } from './SetupScreen';

// As telas da carreira, à esquerda, com o carro da categoria à mostra ao lado:
// primeiro as categorias; dentro de uma, as abas Provas, Garagem e Melhorias. No GT3 há
// também o Campeonato, que ocupa a tela toda, com corridas de um lado e classificação do outro,
// e o Acerto do carro no lugar das Melhorias.

/** Emblemas originais, em SVG. */
const EMBLEMS: Record<CategoryId, string> = {
  novatos: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 42 10v14c0 11-8 18-18 21C14 42 6 35 6 24V10z" fill="#12171f" stroke="#ff6a2b" stroke-width="2.5"/>
    <path d="M27 11 16 26h7l-3 12 12-16h-7z" fill="#ff8a4d"/></svg>`,
  gt3: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 42 10v14c0 11-8 18-18 21C14 42 6 35 6 24V10z" fill="#12171f" stroke="#f4f6fa" stroke-width="2.5"/>
    <path d="M12 17h24M14 24h20M17 31h14" stroke="#ff8a4d" stroke-width="3.5" stroke-linecap="round"/></svg>`,
};

/** A força de cada equipe, na tela de escolha. */
const STRENGTHS: Record<number, string> = { 1: 'Favorita', 0.5: 'Forte', 0: 'Meio do grid', [-0.5]: 'Em crescimento', [-1]: 'Azarão' };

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

const TABS = [['season', 'Campeonato'], ['events', 'Provas'], ['garage', 'Garagem'], ['setup', 'Acerto'], ['upgrades', 'Melhorias']] as const;
type Tab = (typeof TABS)[number][0];
const tabsOf = (category: Category) => TABS.filter(([id]) => (id === 'season' || id === 'setup' ? category.championship : id !== 'upgrades' || !category.championship));
/** A aba em que uma categoria abre: o campeonato, onde há um. */
const firstTab = (category: Category | null): Tab => (category?.championship ? 'season' : 'events');

export interface CareerActions {
  race(category: Category, event: CareerEvent): void;
  /** Opcional: pulse no mapa neon ao selecionar prova. */
  onSelect?(): void;
  /** O carro aparece na pista, ao lado do menu; `team`, com as cores da equipe do campeonato. */
  preview(car: CarId, team: boolean): void;
  back(): void;
  /** Número escolhido pelo jogador, para a classificação; `null` é o da equipe. */
  number(): string | null;
  /** Pontos do traçado de uma pista ("x,z x,z …"), para o desenho na próxima etapa. */
  outline(track: TrackId): string;
}

/** A moldura do desenho da pista, com uma folga para o traço. */
function mapBox(outline: string) {
  const points = outline.split(' ').map((point) => point.split(',').map(Number));
  const xs = points.map(([x]) => x), zs = points.map(([, z]) => z);
  const left = Math.min(...xs), top = Math.min(...zs), width = Math.max(...xs) - left, height = Math.max(...zs) - top;
  const pad = Math.max(width, height) * 0.05;
  return `${left - pad} ${top - pad} ${width + 2 * pad} ${height + 2 * pad}`;
}

interface TeamStanding { team: (typeof TEAMS)[number]; points: number }

/** Soma os pontos dos pilotos; no empate, vale a equipe do piloto mais bem colocado. */
const teamStandings = (pilots: { name: string; points: number }[]): TeamStanding[] => TEAMS.map((team) => {
  const places = team.pilots.map(([name]) => pilots.findIndex((pilot) => pilot.name === name));
  return { team, points: places.reduce((sum, place) => sum + pilots[place].points, 0), best: Math.min(...places) };
}).sort((a, b) => b.points - a.points || a.best - b.best);

export class CareerPanel {
  private readonly overlay = document.createElement('div');
  private readonly card: HTMLElement;
  private category: Category | null = null;
  private tab: Tab = 'events';
  /** A última aba de corrida: CONTINUAR, na garagem, no acerto e nas melhorias, volta para ela. */
  private raceTab: 'events' | 'season' = 'events';
  private chosen: CareerEvent | null = null;
  /** Apertou RECOMEÇAR uma vez; o segundo toque apaga o campeonato em andamento. */
  private sure = false;
  /** Os ajustes do campeonato estão abertos no lugar da classificação. */
  private settings = false;
  /** A equipe marcada na tela de escolha, antes de assinar. */
  private marked = '';
  /** Acabou de assinar: mostra o carro que veio com a equipe. */
  private signed = false;
  /** Que classificação a tabela mostra. */
  private board: 'pilots' | 'teams' = 'pilots';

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
    this.settings = false;
    const tabs = tabsOf(this.category);
    const index = tabs.findIndex(([id]) => id === this.tab);
    this.press('tab', tabs[(index + step + tabs.length) % tabs.length]![0]);
    return true;
  }

  /** O botão principal da tela, para quem usa o controle. */
  confirm() {
    if (this.settings) this.press('back', '');
    else if (!this.category) this.press('category', this.progress.category);
    else if (this.tab === 'season' && this.picking) this.press('sign', '');
    else if (this.tab === 'season' && this.signed) this.press('seen', '');
    else if (this.tab === 'season') this.press(this.race ? 'race' : this.progress.isSeasonOpen(this.category) ? 'new' : 'tab', 'events');
    else if (this.tab !== 'events') this.press('tab', this.raceTab);
    else this.press('race', '');
  }

  /** Falta escolher a equipe da temporada. */
  private get picking() {
    return !!this.category?.championship && !this.progress.seasonOf(this.category).team;
  }

  /** No campeonato e no acerto, o carro é o da equipe; nas outras abas, o da garagem. */
  private carShown(category: Category) {
    const team = (this.tab === 'season' || this.tab === 'setup') && this.progress.seasonOf(category).team ? teamOfPilot(PLAYER) : null;
    return { car: team ? category.cars.find(({ id }) => id === team.model)! : this.progress.carOf(category), team: !!team };
  }

  private preview(category: Category) {
    const { car, team } = this.carShown(category);
    this.actions.preview(car.id, team);
  }

  /** A corrida que LARGAR começa na aba aberta. */
  private get race(): CareerEvent | null {
    if (!this.category || this.tab !== 'season') return this.chosen;
    if (this.picking) return null;
    const next = this.progress.isSeasonOpen(this.category) ? this.progress.nextRace(this.category) : null;
    return next && { ...next, ...this.progress.skyOf(this.category, this.progress.seasonOf(this.category).rounds.length) };
  }

  private enter(category: Category | null, tab: Tab = firstTab(category)) {
    this.category = category;
    this.tab = tab;
    this.sure = false;
    this.settings = false;
    this.signed = false;
    this.marked = '';
    if (category) this.preview(category);
    // Já deixa marcada a próxima prova a vencer.
    const open = category?.events.filter((event) => this.progress.isOpen(category, event)) ?? [];
    this.chosen = open.find((event) => !this.progress.isDone(category!, event)) ?? open[open.length - 1] ?? null;
    this.draw();
  }

  private press(action: string, id: string) {
    const sure = this.sure;
    this.sure = false;
    if (this.category && pressSetup(this.progress, this.setupTrack(this.category), action, id)) this.draw();
    else if (action === 'category') {
      const category = CATEGORIES.find((other) => other.id === id)!;
      this.progress.category = category.id;
      this.enter(category);
    } else if (action === 'settings' || (action === 'back' && this.settings)) {
      this.settings = action === 'settings';
      this.draw();
    } else if (action === 'board') {
      this.board = id as 'pilots' | 'teams';
      this.draw();
    } else if (action === 'option') {
      const [key, value] = id.split(':');
      this.progress.setSeasonOption({ [key]: value });
      this.draw();
    } else if (action === 'tab') {
      this.settings = false;
      this.signed = false;
      this.tab = id as Tab;
      if (this.category) this.preview(this.category);
      this.draw();
    } else if (action === 'team') {
      this.marked = id;
      this.draw();
    } else if (action === 'sign') {
      this.progress.chooseTeam(this.category!, this.marked);
      this.signed = true;
      this.preview(this.category!);
      this.draw();
    } else if (action === 'seen') {
      this.signed = false;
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
      this.marked = '';
      // Começou outro: a equipe volta a ser escolhida.
      this.preview(this.category!);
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
    // Na revelação a tela encolhe, para o carro aparecer ao lado.
    this.overlay.classList.toggle('is-season', !!category && (this.tab === 'setup' || (this.tab === 'season' && !(this.signed && !this.settings))));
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
    if (this.tab === 'season') {
      return this.settings ? this.settingsScreen(category) : this.picking ? this.teamPicker(category, tabs)
        : this.signed ? this.reveal(category) : this.seasonScreen(category, tabs);
    }
    if (this.tab === 'setup') return this.setupScreen(category, tabs);
    const body = this.tab === 'events' ? this.eventList(category) : this.tab === 'garage' ? this.garage(category)
      : `<div class="career-note"><strong>Em breve</strong><p>Aqui você vai poder melhorar motor, freios e pneus do seu carro. Por enquanto, ele corre como saiu da oficina.</p></div>`;
    return `<h2>${category.name}</h2><div class="career-tabs" role="group" aria-label="Telas da categoria">${tabs}</div>
      ${this.tab === 'garage' ? '<div class="career-colours"><div data-colours></div></div>' : ''}
      <div class="career-body">${body}</div>
      <div class="setup-actions"><button type="button" data-do="back">VOLTAR</button>
        ${this.tab === 'events' ? '<button type="button" class="setup-go" data-do="race">LARGAR</button>' : this.continueButton(this.raceTab)}</div>`;
  }

  /** A pista do acerto: a da próxima corrida do campeonato. */
  private setupTrack(category: Category) {
    return (this.progress.nextRace(category) ?? category.championship!.races[0]).track!;
  }

  private setupScreen(category: Category, tabs: string) {
    return `<header class="season-head">${EMBLEMS[category.id]}<h2>${category.name}</h2>
        <div class="career-tabs" role="group" aria-label="Telas da categoria">${tabs}</div></header>
      <div class="career-body tune">${setupRows(this.progress, this.setupTrack(category), this.carShown(category).car.id)}</div>
      <div class="setup-actions"><button type="button" data-do="back">VOLTAR</button>
        <p class="career-hint">Só para você e só no campeonato: os rivais correm com o carro padrão. Cada pista guarda o seu acerto.</p>${this.continueButton('season')}</div>`;
  }

  /** Começo da temporada: a escolha da equipe. O carro só aparece depois de assinar. */
  private teamPicker(category: Category, tabs: string) {
    // Começa marcada a equipe da temporada anterior: ficar ou mudar.
    const { previous } = this.progress.seasonOf(category);
    this.marked ||= previous ?? TEAMS[0].name;
    const teams = TEAMS.map((team) => {
      // O companheiro que o jogador terá: o primeiro piloto da equipe.
      const mate = team.pilots.find(([name]) => name !== PLAYER)![0];
      return `<button type="button" class="team-card" data-do="team" data-id="${team.name}" aria-pressed="${team.name === this.marked}"
        style="--base:${team.base};--accent-car:${team.accent};--ink:${team.light}">
        <strong>${team.name}</strong><em>${STRENGTHS[team.power]}${team.name === previous ? ' · sua equipe' : ''}</em><small>Companheiro: ${mate}</small>
        <span>${team.sponsors.map((sponsor) => `<i>${sponsor}</i>`).join('')}</span></button>`;
    }).join('');
    return `<header class="season-head">${EMBLEMS[category.id]}<h2>Escolha sua equipe</h2>
        <div class="career-tabs" role="group" aria-label="Telas da categoria">${tabs}</div></header>
      <div class="career-body team-pick">${teams}</div>
      <div class="setup-actions"><button type="button" data-do="back">VOLTAR</button>
        <p class="career-hint">Vale a temporada toda. O carro é surpresa: você só conhece depois de assinar.</p>
        <button type="button" data-do="settings">AJUSTES</button><button type="button" class="setup-go" data-do="sign">ASSINAR</button></div>`;
  }

  /** A surpresa: o carro que veio com a equipe, à mostra ao lado. */
  private reveal(category: Category) {
    const team = teamOfPilot(PLAYER), { car } = this.carShown(category);
    return `<h2>Seu carro</h2><div class="career-body"><div class="career-note"><strong>${car.name}</strong>
        <p>Você assinou com a ${team.name}. É este o carro da temporada, sem troca.</p><p>${car.style}</p></div></div>
      <div class="setup-actions"><button type="button" class="setup-go" data-do="seen">CONTINUAR</button></div>`;
  }

  private seasonScreen(category: Category, tabs: string) {
    const { progress } = this, { races, name } = category.championship!, { rounds, titles } = progress.seasonOf(category);
    const open = progress.isSeasonOpen(category), next = progress.nextRace(category), standings = progress.standings(category);
    const place = standings.findIndex((entry) => entry.name === PLAYER) + 1;
    const tracks = races.filter(({ round }) => round === 1).map(({ track }) => track!);
    const cards = tracks.map((track, stage) => this.stageCard(category, track, stage, tracks.length, open ? next : null)).join('');
    const won = titles === 1 ? 'Você já tem 1 troféu.' : titles ? `Você já tem ${titles} troféus.` : 'O campeão leva o troféu.';
    const end = place === 1 ? `<div class="season-end">${TROPHY}<span><strong>Campeão!</strong><small>${name} · ${standings[0].points} pontos</small></span></div>`
      : `<div class="season-end"><span><strong>Fim: ${place}º lugar</strong><small>O título ficou com ${standings[0].name}.</small></span></div>`;
    // Na segunda corrida de cada pista, o grid é a chegada da primeira.
    const grid = next?.round === 2 ? rounds[rounds.length - 1].indexOf(PLAYER) + 1 : 0;
    const note = !open ? `Conclua a prova ${category.events[category.events.length - 1].name} para abrir.`
      : grid ? `Você larga em ${grid}º, onde terminou a 1ª corrida, com pneus ${progress.usedTyres(category, progress.skyOf(category, rounds.length).rain) ? 'usados nela' : 'novos'}.` : next ? 'A classificação decide o grid desta corrida.' : won;
    // Só há pódio e diferença depois da primeira corrida.
    const started = rounds.length > 0, leader = standings[0].points;
    const number = this.actions.number(), mate = teamOfPilot(PLAYER);
    const rows = standings.map(({ name: who, points }, i) => {
      const you = who === PLAYER, medal = started && i < 3 ? ` is-p${i + 1}` : '';
      const results = races.map((_, r) => {
        const finish = (rounds[r]?.indexOf(who) ?? -1) + 1;
        return `<td class="round${finish && finish <= 3 ? ` is-p${finish}` : ''}">${finish || '–'}</td>`;
      }).join('');
      const car = teamLivery(who, number);
      return `<tr class="${you ? 'is-you' : teamOfPilot(who) === mate ? 'is-mate' : ''}" title="${teamOfPilot(who).name}"><td class="pos"><b class="${medal.trim()}">${i + 1}</b></td>
        <th scope="row">${who}</th>
        <td class="number"><i style="--base:${car.base};--accent-car:${car.accent}"></i>${car.number}</td>${results}<td class="points">${points}</td>
        <td class="gap">${!started ? '–' : i === 0 ? 'Líder' : points === leader ? '0' : `−${leader - points}`}</td></tr>`;
    }).join('');
    const head = `<tr><th scope="col" rowspan="2">Pos</th><th scope="col" rowspan="2">Piloto</th><th scope="col" rowspan="2" class="number">Carro</th>
        ${tracks.map((track) => `<th scope="colgroup" colspan="2" class="stage" title="${TRACK_CONFIGS[track].name}">${TRACK_CONFIGS[track].name.slice(0, 3)}</th>`).join('')}
        <th scope="col" rowspan="2">Pts</th><th scope="col" rowspan="2" class="gap">Dif.</th></tr>
      <tr>${races.map((race) => `<th scope="col" class="round" title="${race.name}">${race.round}ª</th>`).join('')}</tr>`;
    // RECOMEÇAR fica antes e longe do botão principal, que é sempre o do canto.
    const fresh = !next ? '<button type="button" class="setup-go" data-do="new">NOVO CAMPEONATO</button>'
      : `${rounds.length ? `<button type="button" class="season-reset" data-do="new">${this.sure ? 'APAGAR OS PONTOS?' : 'RECOMEÇAR'}</button>` : ''}
        ${open ? '<button type="button" class="setup-go" data-do="race">LARGAR</button>' : this.continueButton('events')}`;
    const boards = ([['pilots', 'Pilotos'], ['teams', 'Equipes']] as const).map(([id, label]) => `<button type="button" data-do="board" data-id="${id}" aria-pressed="${this.board === id}">${label}</button>`).join('');
    const teams = teamStandings(standings);
    return `<header class="season-head">${EMBLEMS[category.id]}<h2>${category.name}</h2>
        <div class="career-tabs" role="group" aria-label="Telas da categoria">${tabs}</div>${this.timeline(tracks, rounds.length, races.length)}</header>
      <div class="career-body season"><div class="season-races${next ? '' : ' is-over'}">${next ? '' : end}${cards}</div>
        <section class="season-table" aria-label="Classificação"><h3>${boards}<small>${this.board === 'teams' ? this.teamSituation(teams, rounds.length) : this.situation(standings, rounds.length, !next)}</small></h3>
          ${this.board === 'teams' ? this.teamTable(teams, tracks, rounds) : `<table class="standings"><thead>${head}</thead><tbody>${rows}</tbody></table>`}</section></div>
      <div class="setup-actions"><button type="button" data-do="back">VOLTAR</button><p class="career-hint">${note}</p>
        <button type="button" data-do="settings">AJUSTES</button>${fresh}</div>`;
  }

  /** A classificação de equipes: os pontos dos dois pilotos somados, com o que cada pista rendeu. */
  private teamTable(teams: TeamStanding[], tracks: TrackId[], rounds: string[][]) {
    const started = rounds.length > 0, leader = teams[0].points;
    const rows = teams.map(({ team, points }, i) => {
      const mine = team === teamOfPilot(PLAYER), medal = started && i < 3 ? `is-p${i + 1}` : '';
      const stages = tracks.map((_, stage) => {
        const run = rounds.slice(stage * 2, stage * 2 + 2);
        const sum = run.reduce((total, order, race) => total + team.pilots.reduce((all, [name]) => all + pointsFor(race, order.indexOf(name)), 0), 0);
        return `<td class="stage-points">${run.length ? sum : '–'}</td>`;
      }).join('');
      return `<tr class="${mine ? 'is-you' : ''}"><td class="pos"><b class="${medal}">${i + 1}</b></td>
        <th scope="row"><i class="team-paint" style="--base:${team.base};--accent-car:${team.accent}"></i>${team.name}<small>${team.pilots.map(([name]) => name).join(' · ')}</small></th>
        ${stages}<td class="points">${points}</td><td class="gap">${!started ? '–' : i === 0 ? 'Líder' : points === leader ? '0' : `−${leader - points}`}</td></tr>`;
    }).join('');
    const names = tracks.map((track) => `<th scope="col" title="${TRACK_CONFIGS[track].name}">${TRACK_CONFIGS[track].name.slice(0, 3)}</th>`).join('');
    return `<table class="standings is-teams"><thead><tr><th scope="col">Pos</th><th scope="col">Equipe</th>${names}<th scope="col">Pts</th><th scope="col" class="gap">Dif.</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  private teamSituation(teams: TeamStanding[], done: number) {
    if (!done) return 'Ninguém pontuou ainda';
    const place = teams.findIndex(({ team }) => team === teamOfPilot(PLAYER)) + 1;
    return `Sua equipe: <b>${place}º lugar</b>`;
  }

  /** Uma pista do campeonato, com as suas duas corridas. */
  private stageCard(category: Category, track: TrackId, stage: number, total: number, next: CareerEvent | null) {
    const { races } = category.championship!, { rounds } = this.progress.seasonOf(category), final = stage === total - 1;
    const state = rounds.length >= (stage + 1) * 2 ? 'is-done' : next?.track === track ? 'is-next' : 'is-later';
    const lines = races.map((race, i) => {
      if (race.track !== track) return '';
      const finish = (rounds[i]?.indexOf(PLAYER) ?? -1) + 1, sky = this.progress.skyOf(category, i);
      const time = TIME_OPTIONS.find(([id]) => id === sky.time)![1];
      // Corrida feita mostra o resultado; a que falta, o céu que vai ter.
      // O desenho já diz se chove: a palavra não cabe ao lado do traçado.
      const result = finish ? `<em>${finish}º · +${pointsFor(i, finish - 1)}</em>` : '';
      const forecast = finish ? '' : ` · <u role="img" aria-label="${sky.rain ? 'Chuva' : 'Seco'}">${icon(sky.rain ? 'rain' : 'sun')}</u> ${time}`;
      return `<small class="season-run${race === next ? ' is-next' : ''}"><i>${race.round}ª</i>${race.laps} voltas${forecast}${result}</small>`;
    }).join('');
    const side = state === 'is-next' ? `<svg class="season-map" viewBox="${mapBox(this.actions.outline(track))}" aria-hidden="true"><polygon points="${this.actions.outline(track)}"/></svg>`
      : final ? `<i class="season-tag">${icon('trophy')}Final</i>` : icon(state === 'is-done' ? 'check' : 'lock');
    return `<div class="season-race ${state}${final ? ' is-final' : ''}" style="--i:${stage}"><b>${String(stage + 1).padStart(2, '0')}</b>
      <span><strong>${TRACK_CONFIGS[track].name}</strong>${lines}</span><div class="season-side">${side}</div></div>`;
  }

  /** Os ajustes: chuva e horário das corridas que faltam. */
  private settingsScreen(category: Category) {
    const options = this.progress.seasonOptions;
    const row = (label: string, key: 'weather' | 'time', values: readonly (readonly [string, string])[]) => `<div class="setup-row"><span>${label}</span>
      <div role="group" aria-label="${label}">${values.map(([id, name]) => `<button type="button" data-do="option" data-id="${key}:${id}" aria-pressed="${options[key] === id}">${name}</button>`).join('')}</div></div>`;
    return `<header class="season-head">${EMBLEMS[category.id]}<h2>Ajustes do campeonato</h2></header>
      <div class="career-body season-settings">${row('Clima', 'weather', WEATHER_OPTIONS)}${row('Horário', 'time', TIME_OPTIONS)}
        <p class="career-hint">Vale para as corridas que ainda faltam. No clima aleatório, chove em cerca de uma a cada quatro.</p></div>
      <div class="setup-actions"><button type="button" data-do="back">VOLTAR</button></div>`;
  }

  /** O avanço da temporada: uma bolinha por pista e o troféu no fim. */
  private timeline(tracks: TrackId[], done: number, total: number) {
    const stages = Math.floor(done / 2);
    const steps = tracks.map((track, i) => `<li class="${i < stages ? 'is-done' : i === stages ? 'is-next' : ''}" title="${TRACK_CONFIGS[track].name}">${i < stages ? icon('check') : i + 1}</li>`).join('');
    return `<div class="season-line" aria-label="${done} de ${total} corridas"><span>${done} de ${total} corridas</span>
      <ol>${steps}<li class="is-cup${done === total ? ' is-done' : ''}">${icon('trophy')}</li></ol></div>`;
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
    return category.championship ? `${rows}<p class="career-hint">No campeonato o carro é o da equipe; este vale para as provas e os outros modos.</p>` : rows;
  }
}
