// A conta do campeonato: a ordem de chegada de cada corrida vira pontos.

/** Pontos do 1º ao 10º. */
export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1] as const;
/** Como o jogador aparece nas ordens de chegada. */
export const PLAYER = 'Você';

export interface Standing {
  name: string;
  points: number;
}

/**
 * Classificação depois das corridas dadas. No empate vale quem tem mais
 * vitórias, depois mais segundos lugares e assim por diante; por fim, a última corrida.
 */
export function standingsAfter(rounds: readonly (readonly string[])[], entrants: readonly string[]): Standing[] {
  const places = new Map(entrants.map((name) => [name, rounds.map((order) => order.indexOf(name))]));
  const points = (name: string) => places.get(name)!.reduce((sum, place) => sum + (POINTS[place] ?? 0), 0);
  const count = (name: string, place: number) => places.get(name)!.filter((other) => other === place).length;
  return entrants.map((name) => ({ name, points: points(name) })).sort((a, b) => {
    if (a.points !== b.points) return b.points - a.points;
    for (let place = 0; place < entrants.length; place++) {
      const more = count(b.name, place) - count(a.name, place);
      if (more) return more;
    }
    return (places.get(a.name)!.at(-1) ?? 0) - (places.get(b.name)!.at(-1) ?? 0);
  });
}
