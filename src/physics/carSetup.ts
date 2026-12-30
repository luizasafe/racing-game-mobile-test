import { CARS, carModel, pullAt, type CarModel, type CarSpec, type Gt3Id } from './carSpecs';

// O acerto do carro no Campeonato GT3: cinco ajustes de três níveis. O do meio é o carro
// como saiu da oficina, sem conta nenhuma. Os outros mudam a ficha do carro (`CarSpec`), e a
// física faz o resto. Vale só para o jogador: os rivais correm com o carro padrão.
// Quanto cada nível rende por pista foi medido em voltas simuladas (veja o MAPA.md).

export type SetupKey = 'wing' | 'brakes' | 'gears' | 'suspension' | 'pressure';
/** 0, 1 ou 2; 1 é o padrão. */
export type Setup = Record<SetupKey, number>;
export const STANDARD: Readonly<Setup> = { wing: 1, brakes: 1, gears: 1, suspension: 1, pressure: 1 };

interface Level {
  name: string;
  gain: string;
  loss: string;
  apply?(spec: CarSpec): CarSpec;
}

const aero = (spec: CarSpec, downforce: number, drag: number): CarSpec => (
  { ...spec, aero: { ...spec.aero, downforce: spec.aero.downforce * downforce, drag: spec.aero.drag * drag } });
/** Muda a parte da frente sem mudar a força total; `abs` é quanto da aderência cada eixo usa na freada. */
const bias = (spec: CarSpec, front: number, abs: [number, number]): CarSpec => {
  const total = spec.brakes.front + spec.brakes.rear;
  return { ...spec, brakes: { front: total * front, rear: total * (1 - front), abs } };
};
const gears = (spec: CarSpec, factor: number, pull: [number, number]): CarSpec => ({ ...spec, pull, gearTops: spec.gearTops.map((top) => top * factor) });
const tyre = (spec: CarSpec, change: Partial<CarSpec['tyre']>, grip = 1): CarSpec => (
  { ...spec, tyre: { ...spec.tyre, front: spec.tyre.front * grip, rear: spec.tyre.rear * grip, ...change } });
const springs = (spec: CarSpec, spring: number, damper: number): CarSpec => (
  { ...spec, suspension: { ...spec.suspension, spring: spec.suspension.spring * spring, damper: spec.suspension.damper * damper } });

export const SETUP: { key: SetupKey; label: string; levels: [Level, Level, Level] }[] = [
  { key: 'wing', label: 'Asa', levels: [
    { name: 'Baixa', gain: 'mais velocidade na reta', loss: 'segura menos nas curvas rápidas', apply: (spec) => aero(spec, 0.86, 0.75) },
    { name: 'Média', gain: '', loss: '' },
    { name: 'Alta', gain: 'segura mais nas curvas rápidas', loss: 'menos velocidade na reta', apply: (spec) => aero(spec, 1.18, 1.14) },
  ] },
  { key: 'brakes', label: 'Freio', levels: [
    { name: 'Frente', gain: 'freia mais forte em linha reta', loss: 'vira menos com o freio apertado', apply: (spec) => bias(spec, 0.64, [0.995, 0.975]) },
    { name: 'Meio', gain: '', loss: '' },
    { name: 'Traseira', gain: 'vira melhor com o freio apertado', loss: 'precisa frear um pouco antes', apply: (spec) => bias(spec, 0.56, [0.87, 0.98]) },
  ] },
  { key: 'gears', label: 'Marchas', levels: [
    { name: 'Curtas', gain: 'sai mais forte das curvas', loss: 'acaba o giro no fim da reta', apply: (spec) => gears(spec, 0.94, [1.05, 0.94]) },
    { name: 'Médias', gain: '', loss: '' },
    { name: 'Longas', gain: 'mais fôlego no fim da reta', loss: 'sai mais fraco das curvas', apply: (spec) => gears(spec, 1.06, [0.96, 1.09]) },
  ] },
  { key: 'suspension', label: 'Suspensão', levels: [
    { name: 'Macia', gain: 'segura nas curvas lentas e zebras', loss: 'perde nas curvas rápidas', apply: (spec) => aero(tyre(springs(spec, 0.82, 0.85), { kerb: 0.98 }, 1.02), 0.87, 1) },
    { name: 'Média', gain: '', loss: '' },
    { name: 'Rígida', gain: 'firme nas curvas rápidas', loss: 'perde nas lentas e nas zebras', apply: (spec) => aero(tyre(springs(spec, 1.06, 1.1), { kerb: 0.9 }, 0.99), 1.14, 1) },
  ] },
  { key: 'pressure', label: 'Pressão', levels: [
    { name: 'Baixa', gain: 'mais aderência', loss: 'esquenta e gasta mais rápido', apply: (spec) => tyre(spec, { peakSlip: spec.tyre.peakSlip * 1.04, wear: 1.2, heat: 1.15, rolling: 0.015 }, 1.012) },
    { name: 'Média', gain: '', loss: '' },
    { name: 'Alta', gain: 'dura mais e corre solto na reta', loss: 'menos aderência', apply: (spec) => tyre(spec, { peakSlip: spec.tyre.peakSlip * 0.96, wear: 0.75, heat: 0.9, rolling: 0.009 }, 0.99) },
  ] },
];

/** O que estiver guardado e fizer sentido; o resto fica no padrão. */
export function readSetup(saved: Partial<Setup> | null | undefined): Setup {
  const setup = { ...STANDARD };
  for (const { key } of SETUP) if ([0, 1, 2].includes(saved?.[key] as number)) setup[key] = saved![key]!;
  return setup;
}

/** Velocidade em que o motor e o arrasto empatam na reta plana, em m/s. */
function levelSpeed(spec: CarSpec) {
  const { gearing, torqueAt } = carModel(spec);
  let speed = 40;
  for (; speed < 110; speed += 0.05) {
    const push = Math.max(...gearing.map((ratio) => torqueAt((speed * ratio * 30) / Math.PI) * ratio)) * spec.engine.efficiency * pullAt(spec, speed);
    const drag = spec.aero.drag * speed * speed + (spec.tyre.rolling ?? 0.013) * (spec.mass * 9.81 + spec.aero.downforce * speed * speed);
    if (push < drag) break;
  }
  return speed;
}

const tuned = new Map<string, CarModel>();

/** O GT3 com este acerto; no padrão, é o próprio carro de sempre. */
export function tunedCar(id: Gt3Id, setup: Setup): CarModel {
  const base = CARS[id];
  if (SETUP.every(({ key }) => setup[key] === STANDARD[key])) return base;
  const name = `${id}:${SETUP.map(({ key }) => setup[key]).join('')}`;
  let model = tuned.get(name);
  if (!model) {
    const spec = SETUP.reduce((car, { key, levels }) => levels[setup[key]].apply?.(car) ?? car, base.spec);
    const topSpeed = (spec.topSpeed * levelSpeed(spec)) / levelSpeed(base.spec);
    tuned.set(name, model = carModel({ ...spec, topSpeed }));
  }
  return model;
}
