import type { RaceResult } from '../racing/RaceSession';
import { CATEGORIES, UNLOCK_POSITION, type Category, type CareerEvent, type CategoryId } from './careerData';

// O progresso da carreira, guardado só no aparelho.

export interface EventRecord {
  /** Melhor posição e melhor tempo total, que podem ser de corridas diferentes. */
  position: number;
  timeMs: number;
  races: number;
}

interface Stored {
  category: CategoryId;
  results: Record<string, EventRecord>;
}

const STORAGE_KEY = 'racing-lab-career-v1';

export class CareerProgress {
  /** Última categoria usada. */
  private last: CategoryId = CATEGORIES[0].id;
  private readonly results: Record<string, EventRecord> = {};

  constructor() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Stored> | null;
      if (CATEGORIES.some(({ id }) => id === stored?.category)) this.last = stored!.category!;
      for (const { id } of CATEGORIES.flatMap(({ events }) => events)) {
        const { position, timeMs, races } = stored?.results?.[id] ?? {} as Partial<EventRecord>;
        if (Number.isFinite(position) && Number.isFinite(timeMs)) this.results[id] = { position: position!, timeMs: timeMs!, races: races || 1 };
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

  resultOf(event: CareerEvent): EventRecord | undefined {
    return this.results[event.id];
  }

  isDone(event: CareerEvent) {
    return (this.results[event.id]?.position ?? Infinity) <= UNLOCK_POSITION;
  }

  isOpen(category: Category, event: CareerEvent) {
    const index = category.events.indexOf(event);
    return index === 0 || this.isDone(category.events[index - 1]);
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

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ category: this.last, results: this.results } satisfies Stored));
    } catch { /* vale só nesta visita */ }
  }
}
