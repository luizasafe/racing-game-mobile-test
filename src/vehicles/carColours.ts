import type { Team } from './gt3Livery';

// As cores de carro do jogo. Na sala online ninguém repete a cor de ninguém.

export const CAR_COLOURS = {
  laranja: { label: 'Laranja', team: { base: '#e4520f', dark: '#14171c', light: '#f3f1ea', accent: '#ffb320', number: '27' } },
  azul: { label: 'Azul', team: { base: '#1457d6', dark: '#11151d', light: '#f1f4f8', accent: '#37e0d0', number: '72' } },
  verde: { label: 'Verde', team: { base: '#159a45', dark: '#101a15', light: '#f2f6ee', accent: '#d3f03c', number: '14' } },
  vermelho: { label: 'Vermelho', team: { base: '#c8121f', dark: '#17110f', light: '#f6f1ee', accent: '#ffffff', number: '05' } },
  amarelo: { label: 'Amarelo', team: { base: '#f2c200', dark: '#15161a', light: '#ffffff', accent: '#e2352b', number: '88' } },
  roxo: { label: 'Roxo', team: { base: '#6a2bc4', dark: '#15111d', light: '#f4f1f8', accent: '#ff7ad0', number: '33' } },
} satisfies Record<string, { label: string; team: Team }>;

export type ColourId = keyof typeof CAR_COLOURS;

/** Número escolhido pelo jogador: sempre dois algarismos. */
export const isCarNumber = (value: unknown): value is string => typeof value === 'string' && /^\d\d$/.test(value);

const numbered = new Map<string, Team>();
/** Equipe de uma cor com o número escolhido; sem número, o da própria cor. A mesma escolha dá sempre o mesmo objeto, para o carro não ser repintado à toa. */
export function teamFor(colour: ColourId, number?: string | null): Team {
  const { team } = CAR_COLOURS[colour];
  if (!number) return team;
  let own = numbered.get(colour + number);
  if (!own) numbered.set(colour + number, own = { ...team, number, custom: true });
  return own;
}

/** Também é a cor de cada lugar da sala: o terceiro é verde e o quarto, vermelho. */
export const COLOUR_IDS = Object.keys(CAR_COLOURS) as ColourId[];

export const isColour = (id: unknown): id is ColourId => typeof id === 'string' && Object.hasOwn(CAR_COLOURS, id);

/** Dá a cada um a cor que pediu; se já tem dono ou ninguém pediu, a do lugar dele ou a primeira livre. */
export function shareColours(players: readonly { slot: number; colour: string | null }[]): { slot: number; colour: ColourId }[] {
  const given = new Map<number, ColourId>(), taken = new Set<ColourId>();
  const give = (slot: number, colour: ColourId) => { given.set(slot, colour); taken.add(colour); };
  for (const { slot, colour } of players) if (isColour(colour) && !taken.has(colour)) give(slot, colour);
  for (const { slot } of players) {
    if (given.has(slot)) continue;
    const own = COLOUR_IDS[slot];
    give(slot, taken.has(own) ? COLOUR_IDS.find((id) => !taken.has(id))! : own);
  }
  return players.map(({ slot }) => ({ slot, colour: given.get(slot)! }));
}
