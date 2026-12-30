import type { RaceResult } from '../racing/RaceSession';
import type { CarId } from '../physics/carSpecs';
import { readSetup, type Setup } from '../physics/carSetup';
import { isTrackId, type TrackId } from '../tracks/trackConfigs';
import { PILOT_NAMES } from '../racing/RivalPack';
import { PLAYER, standingsAfter } from './championship';
import { FIRST_SEATS, isSeats, isTeam, joinTeam, movedSeats } from '../racing/teams';
import type { TimeOfDay } from '../graphics/Atmosphere';
import { CATEGORIES, type CareerCar, type CareerEvent, type Category, type CategoryId } from './careerData';

// O progresso da carreira, guardado só no aparelho.

export interface EventRecord {
  /** Melhor posição e melhor tempo total, que podem ser de corridas diferentes. */
  position: number;
  timeMs: number;
  races: number;
}

export interface SeasonRecord {
  /** Ordem de chegada de cada corrida já feita, por nome. */
  rounds: string[][];
  /** Campeonatos vencidos. */
  titles: number;
  /** Chuva e horário sorteados para cada corrida desta temporada. */
  sky?: Sky[];
  /** Como os pneus terminaram a primeira corrida da pista: seguem no carro na segunda. */
  tyres?: UsedTyres;
  /** A equipe do jogador nesta temporada; sem ela, ainda falta escolher. */
  team?: string;
  /** A equipe da temporada anterior, marcada na hora de escolher. */
  previous?: string;
  /** Quem está em cada vaga das equipes nesta temporada. */
  seats?: string[];
  /** Formato das corridas guardadas: o de 3 é o com equipe escolhida. */
  format?: number;
}

export interface UsedTyres {
  /** Em que corrida do campeonato foram gastos, e se eram os de chuva. */
  race: number;
  wet: boolean;
  /** Vida de cada pneu, por piloto. */
  life: Record<string, number[]>;
}

export interface Sky {
  rain: boolean;
  time: TimeOfDay;
}

/** Ajustes do campeonato. */
export interface SeasonOptions {
  weather: 'random' | 'dry' | 'rain';
  time: 'random' | TimeOfDay;
}

export const WEATHER_OPTIONS = [['random', 'Aleatório'], ['dry', 'Seco'], ['rain', 'Chuva']] as const;
export const TIME_OPTIONS = [['random', 'Aleatório'], ['morning', 'Manhã'], ['afternoon', 'Tarde'], ['night', 'Noite']] as const;
/** No clima aleatório, a chance de chover em cada corrida. */
const RAIN_CHANCE = 0.25;
const TIMES: TimeOfDay[] = ['morning', 'afternoon', 'night'];
const FORMAT = 3;

interface Stored {
  category: CategoryId;
  /** Carro escolhido em cada categoria. */
  cars: Partial<Record<CategoryId, CarId>>;
  results: Record<string, EventRecord>;
  /** Campeonato de cada categoria que tem um. */
  seasons: Partial<Record<CategoryId, SeasonRecord>>;
  options?: SeasonOptions;
  /** O acerto do carro em cada pista do campeonato. */
  setups?: Partial<Record<TrackId, Setup>>;
}

const STORAGE_KEY = 'racing-lab-career-v1';

export class CareerProgress {
  /** Última categoria usada. */
  private last: CategoryId = CATEGORIES[0].id;
  private readonly cars: Stored['cars'] = {};
  private readonly results: Record<string, EventRecord> = {};
  private readonly seasons: Stored['seasons'] = {};
  private options: SeasonOptions = { weather: 'random', time: 'random' };
  private readonly setups: Partial<Record<TrackId, Setup>> = {};

  constructor() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Stored> | null;
      if (CATEGORIES.some(({ id }) => id === stored?.category)) this.last = stored!.category!;
      for (const { id, cars } of CATEGORIES) if (cars.some((car) => car.id === stored?.cars?.[id])) this.cars[id] = stored!.cars![id];
      for (const { id } of CATEGORIES.flatMap(({ events }) => events)) {
        const { position, timeMs, races } = stored?.results?.[id] ?? {} as Partial<EventRecord>;
        if (Number.isFinite(position) && Number.isFinite(timeMs)) this.results[id] = { position: position!, timeMs: timeMs!, races: races || 1 };
      }
      for (const { id, championship } of CATEGORIES) {
        const season = stored?.seasons?.[id];
        if (!championship || !Array.isArray(season?.rounds)) continue;
        // Um campeonato começado em um formato antigo recomeça; os troféus ficam.
        const current = season.format === FORMAT;
        this.seasons[id] = {
          rounds: current ? season.rounds.filter(Array.isArray).slice(0, championship.races.length) : [],
          titles: season.titles || 0,
          sky: current && Array.isArray(season.sky) ? season.sky.filter((sky) => TIMES.includes(sky?.time)) : undefined,
          tyres: current && season.tyres?.life ? season.tyres : undefined,
          team: current && isTeam(season.team) ? season.team : undefined,
          previous: isTeam(season.previous) ? season.previous : undefined,
          seats: isSeats(season.seats) ? season.seats : undefined,
          format: FORMAT,
        };
        joinTeam(this.seasons[id]!.team, this.seasons[id]!.seats);
      }
      const { weather, time } = stored?.options ?? {} as Partial<SeasonOptions>;
      if (WEATHER_OPTIONS.some(([id]) => id === weather)) this.options.weather = weather!;
      if (TIME_OPTIONS.some(([id]) => id === time)) this.options.time = time!;
      for (const [track, setup] of Object.entries(stored?.setups ?? {})) if (isTrackId(track)) this.setups[track] = readSetup(setup);
    } catch { /* sem armazenamento ou dado estragado: carreira do começo */ }
  }

  get category() {
    return this.last;
  }

  set category(id: CategoryId) {
    this.last = id;
    this.save();
  }

  carOf({ id, cars }: Category): CareerCar {
    return cars.find((car) => car.id === this.cars[id]) ?? cars[0];
  }

  chooseCar({ id }: Category, car: CarId) {
    this.cars[id] = car;
    this.save();
  }

  resultOf(event: CareerEvent): EventRecord | undefined {
    return this.results[event.id];
  }

  isDone({ unlock }: Category, event: CareerEvent) {
    return (this.results[event.id]?.position ?? Infinity) <= unlock;
  }

  isOpen(category: Category, event: CareerEvent) {
    const index = category.events.indexOf(event);
    return index === 0 || this.isDone(category, category.events[index - 1]);
  }

  /** Guarda uma chegada. Devolve a prova que ela abriu, se abriu alguma. */
  finish(category: Category, event: CareerEvent, { position, timeMs }: RaceResult): CareerEvent | null {
    if (position === null) return null;
    const next = category.events[category.events.indexOf(event) + 1], wasOpen = !next || this.isOpen(category, next);
    const before = this.results[event.id];
    this.results[event.id] = {
      position: Math.min(position, before?.position ?? Infinity),
      timeMs: Math.min(timeMs, before?.timeMs ?? Infinity),
      races: (before?.races ?? 0) + 1,
    };
    this.save();
    return !wasOpen && this.isOpen(category, next) ? next : null;
  }

  /** O campeonato abre com a última prova da categoria concluída. */
  isSeasonOpen(_category: Category) {
    return true; // Liberado para todos (antes exigia concluir a última prova)
  }

  seasonOf({ id }: Category): SeasonRecord {
    return this.seasons[id] ?? { rounds: [], titles: 0 };
  }

  get seasonOptions(): Readonly<SeasonOptions> {
    return this.options;
  }

  /** Vale para as corridas que ainda faltam. */
  setSeasonOption(change: Partial<SeasonOptions>) {
    this.options = { ...this.options, ...change };
    this.save();
  }

  /** Acerto do carro numa pista; vale para as corridas do campeonato nela. */
  setupOf(track: TrackId): Setup {
    return this.setups[track] ?? readSetup(null);
  }

  setSetup(track: TrackId, setup: Setup) {
    this.setups[track] = setup;
    this.save();
  }

  /** Assina com uma equipe no começo da temporada; depois não troca mais. */
  chooseTeam(category: Category, team: string) {
    const season = this.seasonOf(category);
    if (season.team || !isTeam(team)) return;
    this.seasons[category.id] = { ...season, team, format: FORMAT };
    joinTeam(team, season.seats);
    this.save();
  }

  /** Chuva e horário da corrida: o que o ajuste fixar e, no aleatório, o sorteio da temporada. */
  skyOf(category: Category, index: number): Sky {
    const season = this.seasonOf(category), count = category.championship!.races.length;
    let drawn = season.sky;
    if (!drawn || drawn.length < count) {
      drawn = Array.from({ length: count }, (_, i) => season.sky?.[i] ?? { rain: Math.random() < RAIN_CHANCE, time: TIMES[Math.floor(Math.random() * TIMES.length)] });
      this.seasons[category.id] = { ...season, sky: drawn, format: FORMAT };
      this.save();
    }
    const { weather, time } = this.options;
    return { rain: weather === 'random' ? drawn[index].rain : weather === 'rain', time: time === 'random' ? drawn[index].time : time };
  }

  /** Próxima corrida do campeonato; nulo quando ele terminou. */
  nextRace(category: Category): CareerEvent | null {
    return category.championship?.races[this.seasonOf(category).rounds.length] ?? null;
  }

  /**
   * Guarda a ordem de chegada de uma corrida do campeonato. Chamada de novo
   * quando mais alguém cruza a linha, o que ainda pode mudar a ordem atrás do jogador.
   */
  finishRace(category: Category, race: CareerEvent, order: string[]) {
    const { races } = category.championship!, season = this.seasonOf(category), rounds = [...season.rounds];
    const wasChampion = this.isChampion(category);
    rounds[races.findIndex(({ id }) => id === race.id)] = order;
    this.seasons[category.id] = { ...season, rounds, format: FORMAT };
    // Uma chegada atrasada ainda pode dar ou tirar o título.
    this.seasons[category.id]!.titles += Number(this.isChampion(category)) - Number(wasChampion);
    this.save();
  }

  /** Guarda os pneus do fim da primeira corrida de cada pista. */
  keepTyres(category: Category, race: CareerEvent, wet: boolean, life: UsedTyres['life']) {
    if (race.round !== 1) return;
    const index = category.championship!.races.findIndex(({ id }) => id === race.id);
    this.seasons[category.id] = { ...this.seasonOf(category), tyres: { race: index, wet, life } };
    this.save();
  }

  /** O jogo já usado com que se larga na próxima corrida; nulo se ele é novo: pista nova, ou o tempo mudou entre seco e chuva. */
  usedTyres(category: Category, wet: boolean): UsedTyres['life'] | null {
    const { rounds, tyres } = this.seasonOf(category);
    return rounds.length % 2 && tyres?.race === rounds.length - 1 && tyres.wet === wet ? tyres.life : null;
  }

  standings(category: Category) {
    return standingsAfter(this.seasonOf(category).rounds, [PLAYER, ...PILOT_NAMES]);
  }

  /** O campeonato em andamento terminou com o jogador em primeiro. */
  isChampion(category: Category) {
    return !this.nextRace(category) && this.standings(category)[0].name === PLAYER;
  }

  /** Começa outro campeonato: os troféus ficam, a equipe volta a ser escolhida e alguns pilotos mudam. */
  newSeason(category: Category) {
    const season = this.seasonOf(category), previous = season.team ?? season.previous;
    // Sem corrida nem equipe, a temporada anterior não aconteceu: os pilotos ficam onde estão.
    const seats = season.rounds.length ? movedSeats(season.seats ?? FIRST_SEATS) : season.seats;
    this.seasons[category.id] = { ...season, rounds: [], sky: undefined, tyres: undefined, team: undefined, previous, seats, format: FORMAT };
    joinTeam(undefined, seats);
    this.save();
  }

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ category: this.last, cars: this.cars, results: this.results, seasons: this.seasons, options: this.options, setups: this.setups } satisfies Stored));
    } catch { /* vale só nesta visita */ }
  }
}
