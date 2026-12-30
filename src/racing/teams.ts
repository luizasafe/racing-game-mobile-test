import { PLAYER } from '../career/championship';
import type { Gt3Id } from '../physics/carSpecs';
import { TEAM, type Team } from '../vehicles/gt3Livery';

// As equipes do campeonato GT3. Para passar de cinco para dez, entram aqui as equipes
// novas e, em `RivalPack.ts`, os pilotos delas; a classificação de equipes segue a lista.

export interface RaceTeam {
  name: string;
  /** Cores dos dois carros. */
  base: string;
  accent: string;
  dark: string;
  light: string;
  /** Modelo dos dois carros; `null` é a equipe do jogador, que corre no modelo escolhido na garagem. */
  model: Gt3Id | null;
  /** Os dois pilotos e os números deles. O número do jogador é o que ele escolheu. */
  pilots: readonly (readonly [name: string, number: string])[];
}

export const TEAMS: readonly RaceTeam[] = [
  { name: 'Apex Racing Lab', base: TEAM.base, accent: TEAM.accent, dark: TEAM.dark, light: TEAM.light, model: null, pilots: [[PLAYER, TEAM.number], ['Cora Vidal', '07']] },
  { name: 'Scuderia Vento Sul', base: '#c8121f', accent: '#ffffff', dark: '#17110f', light: '#f6f1ee', model: 'gt3', pilots: [['Otto Belmar', '91'], ['Davi Rangel', '23']] },
  { name: 'Nordwald Motorsport', base: '#10543a', accent: '#c9d1d9', dark: '#0b1712', light: '#e6ecef', model: 'velkaro', pilots: [['Lia Quadros', '11'], ['Nando Frey', '77']] },
  { name: 'Azzurra Corse', base: '#1457d6', accent: '#f1f4f8', dark: '#11151d', light: '#f1f4f8', model: 'lacerta', pilots: [['Téo Marins', '41'], ['Ivo Sartori', '50']] },
  { name: 'Falcão Negro GP', base: '#141416', accent: '#d4a32a', dark: '#050506', light: '#e9c46a', model: 'gt3', pilots: [['Ruy Calvet', '64'], ['Bia Toral', '18']] },
];

export const teamOfPilot = (pilot: string) => TEAMS.find(({ pilots }) => pilots.some(([name]) => name === pilot))!;

const liveries = new Map<string, Team>();
/**
 * A pintura do carro de um piloto no campeonato. `player` é o número escolhido pelo jogador.
 * A mesma escolha dá sempre o mesmo objeto, para o carro não ser repintado à toa.
 */
export function teamLivery(pilot: string, player: string | null = null): Team {
  const team = teamOfPilot(pilot);
  let number = team.pilots.find(([name]) => name === pilot)![1];
  if (pilot === PLAYER) number = player ?? number;
  // O companheiro não repete o número do jogador.
  else if (number === player && team.model === null) number = player === '08' ? '09' : '08';
  const key = `${pilot} ${number}`;
  let livery = liveries.get(key);
  // `custom` faz o número aparecer também no Lacerta.
  if (!livery) liveries.set(key, livery = { base: team.base, accent: team.accent, dark: team.dark, light: team.light, number, custom: true });
  return livery;
}
