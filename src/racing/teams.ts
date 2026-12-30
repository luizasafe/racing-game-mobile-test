import { PLAYER } from '../career/championship';
import { carModel, type CarModel, type Gt3Id } from '../physics/carSpecs';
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
  /** Modelo dos dois carros, o mesmo em todas as temporadas. */
  model: Gt3Id;
  /** Patrocinadores fictícios, do principal ao menor; vão também na pintura. */
  sponsors: readonly [string, string, string];
  /** Força da equipe, como na F1: de -1 (fundo do grid) a 1 (favorita). Vale por cima do modelo. */
  power: number;
  /** Os dois pilotos e os números deles. O número do jogador é o que ele escolheu. */
  pilots: readonly (readonly [name: string, number: string])[];
}

/** As equipes sem o jogador, com os pilotos da primeira temporada; a primeira tem uma vaga só, além da dele. */
const ROSTER: readonly RaceTeam[] = [
  { name: 'Apex Racing Lab', base: TEAM.base, accent: TEAM.accent, dark: TEAM.dark, light: TEAM.light, power: 0, model: 'gt3', sponsors: ['APEX', 'INTERLAB', 'RACING LAB'], pilots: [['Cora Vidal', '07']] },
  { name: 'Scuderia Vento Sul', base: '#c8121f', accent: '#ffffff', dark: '#17110f', light: '#f6f1ee', power: 1, model: 'carmim', sponsors: ['BRISA COLA', 'TURBINA', 'SULTEC'], pilots: [['Otto Belmar', '91'], ['Davi Rangel', '23']] },
  { name: 'Nordwald Motorsport', base: '#10543a', accent: '#c9d1d9', dark: '#0b1712', light: '#e6ecef', power: -1, model: 'lacerta', sponsors: ['FJORDA', 'KIEFER OIL', 'BOREAL'], pilots: [['Lia Quadros', '11'], ['Nando Frey', '77']] },
  { name: 'Azzurra Corse', base: '#1457d6', accent: '#f1f4f8', dark: '#11151d', light: '#f1f4f8', power: -0.5, model: 'velkaro', sponsors: ['MARELLA', 'VELOCE CAFFÈ', 'ONDA TEL'], pilots: [['Téo Marins', '41'], ['Ivo Sartori', '50']] },
  { name: 'Falcão Negro GP', base: '#141416', accent: '#d4a32a', dark: '#050506', light: '#e9c46a', power: 0.5, model: 'vespera', sponsors: ['OURO FIXO', 'NOITE ENERGY', 'GARRA'], pilots: [['Ruy Calvet', '64'], ['Bia Toral', '18']] },
];

/** Os pilotos do jogo, na ordem das vagas da primeira temporada: uma na Apex e duas em cada outra equipe. */
const DRIVERS = ROSTER.flatMap(({ pilots }) => pilots);
export const FIRST_SEATS: readonly string[] = DRIVERS.map(([name]) => name);
export const isSeats = (seats: unknown): seats is string[] => Array.isArray(seats) && seats.length === FIRST_SEATS.length && FIRST_SEATS.every((name) => seats.includes(name));

/** De uma temporada para a outra, duas trocas de vaga entre pilotos de equipes diferentes. */
export function movedSeats(seats: readonly string[], random = Math.random): string[] {
  const next = [...seats], team = (seat: number) => Math.ceil(seat / 2);
  for (let swaps = 0; swaps < 2;) {
    const a = Math.floor(random() * next.length), b = Math.floor(random() * next.length);
    if (team(a) === team(b)) continue;
    [next[a], next[b]] = [next[b], next[a]];
    swaps++;
  }
  return next;
}

/** As equipes com os pilotos nas vagas dadas e o jogador na escolhida. O segundo piloto dela passa para a vaga da Apex. */
function withPlayer(name?: string, seats: readonly string[] = FIRST_SEATS): RaceTeam[] {
  const chosen = Math.max(0, ROSTER.findIndex((team) => team.name === name));
  const seated = seats.map((pilot) => DRIVERS.find(([other]) => other === pilot)!);
  const pairs = ROSTER.map((_, i) => (i ? seated.slice(i * 2 - 1, i * 2 + 1) : seated.slice(0, 1)));
  const moved = chosen ? pairs[chosen][1] : null;
  return ROSTER.map((team, i) => {
    const pilots = i === chosen ? [[PLAYER, TEAM.number] as const, pairs[i][0]]
      : i === 0 && moved ? [...pairs[i], moved] : pairs[i];
    return { ...team, pilots };
  });
}

/** A grade da temporada em andamento. */
export let TEAMS: readonly RaceTeam[] = withPlayer();
/** Monta a grade: o jogador na equipe (pelo nome; sem nome, na Apex) e os outros nas vagas. */
export function joinTeam(name?: string, seats?: readonly string[]) {
  TEAMS = withPlayer(name, seats);
}

/** Quanto cada ponto de força muda o motor, a aderência e o ritmo do rival. */
const TORQUE = 0.025, GRIP = 0.008;
export const PACE_EDGE = 0.004;
const prepared = new WeakMap<CarModel, Map<number, CarModel>>();

/** O carro como a equipe o prepara. */
export function teamCar(car: CarModel, power: number): CarModel {
  if (!power) return car;
  let byPower = prepared.get(car);
  if (!byPower) prepared.set(car, byPower = new Map());
  let own = byPower.get(power);
  if (!own) {
    const { spec } = car, grip = 1 + GRIP * power;
    byPower.set(power, own = carModel({
      ...spec,
      engine: { ...spec.engine, peakTorque: spec.engine.peakTorque * (1 + TORQUE * power) },
      tyre: { ...spec.tyre, front: spec.tyre.front * grip, rear: spec.tyre.rear * grip },
    }));
  }
  return own;
}

export const isTeam = (name: unknown): name is string => ROSTER.some((team) => team.name === name);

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
  else if (number === player && team === teamOfPilot(PLAYER)) number = player === '08' ? '09' : '08';
  const key = `${team.name} ${pilot} ${number}`;
  let livery = liveries.get(key);
  // `custom` faz o número aparecer também no Lacerta.
  if (!livery) liveries.set(key, livery = { base: team.base, accent: team.accent, dark: team.dark, light: team.light, sponsors: team.sponsors, number, custom: true });
  return livery;
}
