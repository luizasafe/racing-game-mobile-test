import type { VehicleBody } from './VehicleBody';

// Vácuo: o carro da frente arrasta o ar junto com ele, e quem vem colado atrás
// encontra menos vento. Vale para todos os carros de verdade; nada aparece na tela.

type Vector = { x: number; y: number; z: number };

/** O ar que um carro deixa em movimento atrás dele. */
export interface Wake {
  position: Vector;
  /** Para onde o carro aponta, vetor unitário. */
  forward: Vector;
  velocity: Vector;
}

/** Bem colado, o ar anda a esta fração da velocidade do carro da frente. */
const STRENGTH = 0.105;
/** Metros entre o centro dos dois carros: até `full` o vácuo é inteiro e em `none` acabou. */
const BEHIND = { full: 6.5, none: 60 };
/** Metros para o lado: a partir de `full` ele diminui, e em `none` já se saiu de trás. */
const ASIDE = { full: 0.7, none: 2.2 };

const fade = (value: number, { full, none }: { full: number; none: number }) =>
  Math.min(1, Math.max(0, (none - value) / (none - full)));

/** Velocidade do ar, em m/s, que o carro em `position` encontra a favor dele. Vale só o vácuo mais forte. */
export function towingAir(position: Vector, forward: Vector, wakes: Iterable<[VehicleBody, Wake]>, self: VehicleBody) {
  let strongest = 0;
  for (const [car, { position: ahead, forward: facing, velocity }] of wakes) {
    if (car === self) continue;
    const dx = ahead.x - position.x, dz = ahead.z - position.z;
    const behind = dx * facing.x + dz * facing.z;
    if (behind <= 0 || behind >= BEHIND.none) continue;
    const near = fade(behind, BEHIND);
    // Perto o efeito cresce mais depressa.
    const pull = STRENGTH * near * near * fade(Math.abs(dx * facing.z - dz * facing.x), ASIDE);
    strongest = Math.max(strongest, pull * (velocity.x * forward.x + velocity.y * forward.y + velocity.z * forward.z));
  }
  return strongest;
}
