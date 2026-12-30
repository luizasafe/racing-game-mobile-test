// A conta do campeonato: a ordem de chegada de cada corrida vira pontos.

/**
 * Pontos do 1º ao 5º na primeira corrida de cada pista (3 voltas) e na segunda (5 voltas),
 * que vale na proporção das voltas a mais: cinco terços, arredondados.
 */
export const POINTS = [[5, 4, 3, 2, 1], [8, 7, 5, 3, 2]] as const;
/** Pontos de quem chegou em `place` (0 é o vencedor) na corrida `race` do campeonato (0 é a primeira). */
export const pointsFor = (race: number, place: number) => POINTS[race % 2][place] ?? 0;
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
  const points = (name: string) => places.get(name)!.reduce((sum, place, race) => sum + pointsFor(race, place), 0);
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
