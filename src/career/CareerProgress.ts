import type { RaceResult } from '../racing/RaceSession';
import type { CarId } from '../physics/carSpecs';
import { PILOT_NAMES } from '../racing/RivalPack';
import { PLAYER, standingsAfter } from './championship';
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
}

interface Stored {
  category: CategoryId;
  /** Carro escolhido em cada categoria. */
  cars: Partial<Record<CategoryId, CarId>>;
  results: Record<string, EventRecord>;
  /** Campeonato de cada categoria que tem um. */
  seasons: Partial<Record<CategoryId, SeasonRecord>>;
}

const STORAGE_KEY = 'racing-lab-career-v1';

export class CareerProgress {
  /** Última categoria usada. */
  private last: CategoryId = CATEGORIES[0].id;
  private readonly cars: Stored['cars'] = {};
  private readonly results: Record<string, EventRecord> = {};
  private readonly seasons: Stored['seasons'] = {};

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
        this.seasons[id] = { rounds: season.rounds.filter(Array.isArray).slice(0, championship.races.length), titles: season.titles || 0 };
      }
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
    rounds[races.indexOf(race)] = order;
    this.seasons[category.id] = { ...season, rounds };
    // Uma chegada atrasada ainda pode dar ou tirar o título.
    this.seasons[category.id]!.titles += Number(this.isChampion(category)) - Number(wasChampion);
    this.save();
  }

  standings(category: Category) {
    return standingsAfter(this.seasonOf(category).rounds, [PLAYER, ...PILOT_NAMES]);
  }

  /** O campeonato em andamento terminou com o jogador em primeiro. */
  isChampion(category: Category) {
    return !this.nextRace(category) && this.standings(category)[0].name === PLAYER;
  }

  /** Começa outro campeonato; os troféus ficam. */
  newSeason(category: Category) {
    this.seasons[category.id] = { ...this.seasonOf(category), rounds: [] };
    this.save();
  }

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ category: this.last, cars: this.cars, results: this.results, seasons: this.seasons } satisfies Stored));
    } catch { /* vale só nesta visita */ }
  }
}
