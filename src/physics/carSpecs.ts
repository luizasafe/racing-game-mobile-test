// Ficha mecânica de cada carro. A física (`Gt3Vehicle`) é uma só; o que muda
// de um carro para outro são estes números e o eixo que recebe o motor.

const GRAVITY = 9.81;

export type HatchId = 'trovao' | 'solenne' | 'bravor' | 'agata' | 'faisca';
/** Os GT3 saem da mesma ficha, com diferenças pequenas (`GT3_TRAITS`). */
export type Gt3Id = 'gt3' | 'velkaro' | 'lacerta' | 'carmim' | 'vespera';
export type CarId = Gt3Id | HatchId;
export const isGt3 = (id: CarId): id is Gt3Id => id === 'gt3' || id === 'velkaro' || id === 'lacerta' || id === 'carmim' || id === 'vespera';

export interface CarSpec {
  id: CarId;
  driven: 'front' | 'rear';
  /** Carro com piloto, em kg. */
  mass: number;
  wheelbase: number;
  /** Do eixo do carro ao centro da roda. */
  halfTrack: number;
  /** Caixa de colisão e inércia por kg, em x, y e z. */
  body: { halfSize: [number, number, number]; inertia: [number, number, number] };
  centreOfMass: { x: number; y: number; z: number };
  wheelRadius: number;
  suspension: { height: number; travel: number; spring: number; damper: number };
  tyre: {
    front: number; rear: number; loadSensitivity: number; peakSlip: number; shape: number; kerb: number; grass: number;
    /** Do acerto do carro: desgaste e calor em relação ao normal, e resistência ao rolar. */
    wear?: number; heat?: number; rolling?: number;
  };
  aero: { downforce: number; drag: number; balanceZ: number };
  engine: {
    peakTorque: number; efficiency: number; idle: number; launch: number; redline: number;
    shiftUp: number; shiftDown: number;
    /** Abaixo deste giro o modo manual reduz sozinho. */
    stall: number;
    /** Freio-motor em Nm: fixo e por rpm. */
    friction: [number, number];
    /** Freio-motor a mais com o pé fora do acelerador, em Nm por rpm. */
    liftOff: number;
    curve: number[][];
  };
  gearTops: number[];
  /** Do acerto das marchas: força a mais ou a menos na saída das curvas e no fim da reta (veja `pullAt`). */
  pull?: [number, number];
  shiftSeconds: number;
  /** Força máxima por roda, em N. */
  /** `abs`: parte da aderência que o ABS deixa a freada usar, na frente e atrás. */
  brakes: { front: number; rear: number; abs?: [number, number] };
  maxSteer: number;
  /** Velocidade máxima em reta plana, medida em simulação, em km/h. */
  topSpeed: number;
}

/**
 * Referência mecânica: Mercedes-AMG GT3. V8 6.3 aspirado dianteiro, câmbio
 * sequencial de 6 marchas junto ao eixo traseiro, 550 cv a 7.300 rpm, 650 Nm a
 * 4.800 rpm, 1.285 kg, ABS e controle de tração. Fontes: hauptracingteam.de e
 * mercedes-amg.com. O que o fabricante não publica (relações de marcha, giro
 * máximo, distribuição de peso, aerodinâmica e pneus) é estimativa, conferida
 * pelo tempo de volta real da categoria em Interlagos (1min33s8 em 2025).
 */
export const GT3: CarSpec = {
  id: 'gt3',
  driven: 'rear',
  wheelbase: 2.7,
  halfTrack: 0.82,
  body: { halfSize: [0.98, 0.43, 2.2], inertia: [1.55, 1.65, 0.36] },
  /** 1.285 kg mais o piloto. */
  mass: 1365,
  /** Baixo e atrás do meio: 47% do peso na frente, 53% atrás. */
  centreOfMass: { x: 0, y: -0.24, z: 0.08 },
  wheelRadius: 0.36,
  suspension: { height: 0.073, travel: 0.16, spring: 110000, damper: 7500 },
  tyre: {
    front: 1.5,
    rear: 1.62,
    /** Perda de aderência relativa quando a carga dobra. */
    loadSensitivity: 0.09,
    /** Ângulo de deriva do pico, em radianos (cerca de 7 graus). */
    peakSlip: 0.125,
    shape: 1.35,
    kerb: 0.93,
    grass: 0.42,
  },
  aero: { downforce: 2.1, drag: 0.72, balanceZ: 0.12 },
  engine: {
    peakTorque: 650, efficiency: 0.9, idle: 1100, launch: 4000, redline: 7700, shiftUp: 7500, shiftDown: 6000, stall: 2000, friction: [35, 0.009], liftOff: 0.015,
    curve: [[1000, 0.6], [2500, 0.8], [3800, 0.95], [4800, 1], [5800, 0.97], [6600, 0.89], [7300, 0.815], [7700, 0.73], [7900, 0]],
  },
  /** Velocidade de cada marcha no limite de giro, em km/h. */
  gearTops: [104, 140, 177, 214, 252, 292],
  shiftSeconds: 0.08,
  brakes: { front: 10500, rear: 7000 },
  maxSteer: 0.42,
  topSpeed: 280,
};

/**
 * Trovão GT, o primeiro carro da categoria Novatos: hatch leve de rua, 2.0
 * aspirado de 120 cv e 170 Nm, 990 kg mais o piloto, tração dianteira e câmbio
 * de 5 marchas. Números de equilíbrio do jogo. Com o peso e a tração na frente,
 * ele abre a curva quando se acelera cedo demais e fecha quando se tira o pé.
 */
export const TROVAO: CarSpec = {
  id: 'trovao',
  driven: 'front',
  mass: 1065,
  wheelbase: 2.46,
  halfTrack: 0.71,
  body: { halfSize: [0.82, 0.43, 1.92], inertia: [1.35, 1.45, 0.34] },
  /** Alto e na frente: 61% do peso nas rodas dianteiras. */
  centreOfMass: { x: 0, y: -0.16, z: -0.27 },
  wheelRadius: 0.3,
  suspension: { height: 0.133, travel: 0.17, spring: 42000, damper: 3600 },
  tyre: { front: 1.08, rear: 1.12, loadSensitivity: 0.11, peakSlip: 0.14, shape: 1.35, kerb: 0.93, grass: 0.45 },
  aero: { downforce: 0.05, drag: 0.42, balanceZ: 0 },
  engine: {
    peakTorque: 170, efficiency: 0.9, idle: 900, launch: 2700, redline: 6500, shiftUp: 6300, shiftDown: 4300,
    stall: 1400, friction: [12, 0.03], liftOff: 0.008,
    curve: [[900, 0.62], [2000, 0.85], [3400, 1], [4500, 0.97], [5600, 0.885], [6200, 0.78], [6500, 0.68], [6700, 0]],
  },
  gearTops: [52, 90, 129, 168, 208],
  shiftSeconds: 0.2,
  brakes: { front: 4900, rear: 2000 },
  maxSteer: 0.5,
  topSpeed: 196,
};

/** Solenne: 1.6 de 110 cv, 1.080 kg. O mais fácil: macio, traseira presa e motor que responde cedo. */
const SOLENNE: CarSpec = {
  id: 'solenne',
  driven: 'front',
  mass: 1155,
  wheelbase: 2.5,
  halfTrack: 0.725,
  body: { halfSize: [0.83, 0.43, 1.95], inertia: [1.38, 1.48, 0.35] },
  centreOfMass: { x: 0, y: -0.17, z: -0.25 },
  wheelRadius: 0.305,
  suspension: { height: 0.128, travel: 0.17, spring: 40000, damper: 3800 },
  tyre: { front: 1.08, rear: 1.17, loadSensitivity: 0.1, peakSlip: 0.145, shape: 1.3, kerb: 0.94, grass: 0.45 },
  aero: { downforce: 0.05, drag: 0.37, balanceZ: 0 },
  engine: {
    peakTorque: 155, efficiency: 0.9, idle: 850, launch: 2600, redline: 6300, shiftUp: 6100, shiftDown: 4100,
    stall: 1400, friction: [11, 0.028], liftOff: 0.0075,
    curve: [[850, 0.68], [1800, 0.9], [3000, 1], [4400, 0.98], [5600, 0.89], [6100, 0.78], [6300, 0.7], [6500, 0]],
  },
  gearTops: [50, 87, 125, 163, 202],
  shiftSeconds: 0.18,
  brakes: { front: 5200, rear: 2200 },
  maxSteer: 0.5,
  topSpeed: 196,
};

/** Bravor RS: 2.0 de 145 cv, 1.160 kg. O mais forte e o que mais freia; pesado na frente, abre se acelerar cedo. */
const BRAVOR: CarSpec = {
  id: 'bravor',
  driven: 'front',
  mass: 1235,
  wheelbase: 2.58,
  halfTrack: 0.745,
  body: { halfSize: [0.86, 0.43, 2], inertia: [1.45, 1.55, 0.36] },
  centreOfMass: { x: 0, y: -0.15, z: -0.32 },
  wheelRadius: 0.315,
  suspension: { height: 0.118, travel: 0.16, spring: 54000, damper: 4700 },
  tyre: { front: 1.13, rear: 1.14, loadSensitivity: 0.12, peakSlip: 0.13, shape: 1.35, kerb: 0.92, grass: 0.45 },
  aero: { downforce: 0.12, drag: 0.45, balanceZ: 0.1 },
  engine: {
    peakTorque: 200, efficiency: 0.9, idle: 900, launch: 2800, redline: 6500, shiftUp: 6300, shiftDown: 4300,
    stall: 1400, friction: [14, 0.034], liftOff: 0.009,
    curve: [[900, 0.62], [2200, 0.86], [4000, 1], [4800, 0.97], [5800, 0.88], [6300, 0.79], [6500, 0.7], [6700, 0]],
  },
  gearTops: [54, 91, 129, 168, 212],
  shiftSeconds: 0.17,
  brakes: { front: 6200, rear: 2500 },
  maxSteer: 0.48,
  topSpeed: 205,
};

/** Ágata SE: 1.6 de 128 cv, 1.080 kg. Gira alto, tem seis marchas curtas e a traseira ajuda a virar. */
const AGATA: CarSpec = {
  id: 'agata',
  driven: 'front',
  mass: 1155,
  wheelbase: 2.5,
  halfTrack: 0.73,
  body: { halfSize: [0.83, 0.43, 1.93], inertia: [1.32, 1.36, 0.34] },
  centreOfMass: { x: 0, y: -0.18, z: -0.2 },
  wheelRadius: 0.305,
  suspension: { height: 0.128, travel: 0.165, spring: 48000, damper: 4100 },
  tyre: { front: 1.11, rear: 1.1, loadSensitivity: 0.1, peakSlip: 0.13, shape: 1.33, kerb: 0.93, grass: 0.45 },
  aero: { downforce: 0.07, drag: 0.39, balanceZ: 0.1 },
  engine: {
    peakTorque: 160, efficiency: 0.9, idle: 950, launch: 3000, redline: 7000, shiftUp: 6800, shiftDown: 5000,
    stall: 1500, friction: [12, 0.03], liftOff: 0.008,
    curve: [[950, 0.55], [2200, 0.75], [3600, 0.92], [4800, 1], [6300, 0.892], [6800, 0.8], [7000, 0.72], [7200, 0]],
  },
  gearTops: [46, 74, 103, 133, 164, 200],
  shiftSeconds: 0.15,
  brakes: { front: 5400, rear: 2200 },
  maxSteer: 0.52,
  topSpeed: 200,
};

/** Faísca TB: 1.0 turbo de 116 cv, 1.120 kg. Força toda em baixo giro e marchas longas; em alta, o fôlego acaba. */
const FAISCA: CarSpec = {
  id: 'faisca',
  driven: 'front',
  mass: 1195,
  wheelbase: 2.53,
  halfTrack: 0.725,
  body: { halfSize: [0.83, 0.43, 1.96], inertia: [1.38, 1.46, 0.35] },
  centreOfMass: { x: 0, y: -0.17, z: -0.24 },
  wheelRadius: 0.31,
  suspension: { height: 0.123, travel: 0.17, spring: 45000, damper: 4000 },
  tyre: { front: 1.09, rear: 1.13, loadSensitivity: 0.105, peakSlip: 0.14, shape: 1.33, kerb: 0.93, grass: 0.45 },
  aero: { downforce: 0.05, drag: 0.4, balanceZ: 0 },
  engine: {
    peakTorque: 160, efficiency: 0.9, idle: 900, launch: 2300, redline: 6000, shiftUp: 5700, shiftDown: 3400,
    stall: 1300, friction: [9, 0.024], liftOff: 0.0065,
    curve: [[900, 0.42], [1500, 0.7], [2000, 1], [4500, 1], [5100, 0.96], [5500, 0.86], [6000, 0.68], [6200, 0]],
  },
  gearTops: [51, 92, 134, 175, 214],
  shiftSeconds: 0.2,
  brakes: { front: 5400, rear: 2200 },
  maxSteer: 0.5,
  topSpeed: 193,
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Quanto da aderência o ABS de fábrica usa na freada, e o máximo que um acerto alcança. */
export const ABS = 0.96, FULL_ABS = 0.998;

/** Quanto do limite teórico dos pneus o carro sustenta na prática. */
const USABLE_GRIP = 0.87;

/** De 130 a 250 km/h a força passa do primeiro para o segundo número de `pull`; sem ele, nada muda. */
export function pullAt({ pull }: CarSpec, speed: number) {
  return pull ? pull[0] + (pull[1] - pull[0]) * clamp((speed * 3.6 - 130) / 120, 0, 1) : 1;
}

/** A ficha de um carro com tudo o que se calcula a partir dela. */
export type CarModel = ReturnType<typeof carModel>;

export function carModel(spec: CarSpec) {
  const { mass, tyre, aero, engine, suspension, wheelbase, halfTrack } = spec;
  const staticLoad = (mass * GRAVITY) / 4;
  /** Curso com o carro parado: referência para o desenho das rodas. */
  const staticCompression = staticLoad / suspension.spring;
  /** Radianos do motor por metro percorrido, em cada marcha. */
  const gearing = spec.gearTops.map((kmh) => (engine.redline * Math.PI) / 30 / (kmh / 3.6));
  const gripAt = (speed: number, grip = 1) =>
    grip * tyre.front * USABLE_GRIP * (GRAVITY + (aero.downforce * speed * speed) / mass);
  /** Freada em relação ao ABS de fábrica (0,96), com o peso que a freada joga na frente. */
  const braking = spec.brakes.abs ? (0.73 * spec.brakes.abs[0] + 0.27 * spec.brakes.abs[1]) / ABS : 1;
  const dragAt = (speed: number) => (aero.drag * speed * speed) / mass;

  function torqueAt(rpm: number) {
    const { curve, peakTorque } = engine;
    let i = 1;
    while (i < curve.length - 1 && curve[i][0] < rpm) i++;
    const [r0, t0] = curve[i - 1], [r1, t1] = curve[i];
    return peakTorque * (t0 + (t1 - t0) * clamp((rpm - r0) / (r1 - r0), 0, 1));
  }

  return {
    spec, staticLoad, staticCompression, gearing, torqueAt,
    suspensionRest: suspension.height + staticCompression,
    wheels: [true, false].flatMap((front) => [-1, 1].map((side) => (
      { x: side * halfTrack, y: -0.25, z: ((front ? -1 : 1) * wheelbase) / 2, front }))),
    /** Fim de curso do volante em cada velocidade: leva os pneus da frente pouco além do limite. */
    steerLimitAt(speed: number, grip = 1) {
      const available = grip * tyre.front * (GRAVITY + (aero.downforce * speed * speed) / mass);
      return Math.min(spec.maxSteer, (wheelbase * available) / Math.max(speed * speed, 1) + tyre.peakSlip * 0.95);
    },
    /**
     * Limites do carro em pista plana, para guias e pilotos automáticos.
     * Velocidade em m/s, acelerações em m/s².
     */
    limits: {
      topSpeed: spec.topSpeed / 3.6,
      cornering: gripAt,
      braking: (speed: number, grip = 1) =>
        Math.min(gripAt(speed, grip) * braking, (2 * (spec.brakes.front + spec.brakes.rear)) / mass) + dragAt(speed),
    },
  };
}

/** Velocidade em que o motor e o arrasto empatam na reta plana, em m/s. */
export function levelSpeed(spec: CarSpec) {
  const { gearing, torqueAt } = carModel(spec);
  let speed = 40;
  for (; speed < 110; speed += 0.05) {
    const push = Math.max(...gearing.map((ratio) => torqueAt((speed * ratio * 30) / Math.PI) * ratio)) * spec.engine.efficiency * pullAt(spec, speed);
    const drag = spec.aero.drag * speed * speed + (spec.tyre.rolling ?? 0.013) * (spec.mass * 9.81 + spec.aero.downforce * speed * speed);
    if (push < drag) break;
  }
  return speed;
}

/** O que cada GT3 tem de diferente do primeiro, que é a referência; 1 é igual a ele. */
interface Traits {
  power: number;
  mass: number;
  downforce: number;
  drag: number;
  /** Aderência dos pneus da frente e de trás: a média é a do carro, a diferença é o jeito de ele virar. */
  grip: [front: number, rear: number];
  /** Quanto da aderência a freada usa. */
  brakes: number;
  /** Desgaste dos pneus. */
  wear: number;
}

/**
 * Tabela pedida pelo Asafe em 30/12/2026: potência, peso, downforce, aderência média e freio.
 * O arrasto e a divisão da aderência entre os eixos equilibram os tempos de volta, medidos em
 * simulação nas quatro pistas: cada carro tem o seu forte e nenhum é o melhor em todas.
 */
const GT3_TRAITS: Record<Exclude<Gt3Id, 'gt3'>, Traits> = {
  /** Ágil: a frente responde mais e segura nas curvas rápidas; a traseira avisa menos. */
  velkaro: { power: 0.99, mass: 0.98, downforce: 1.04, drag: 1.05, grip: [1.015, 1.005], brakes: 0.99, wear: 1 },
  /** Estável: a traseira segura mais que a frente, freia tarde e poupa pneu. */
  lacerta: { power: 0.98, mass: 1.02, downforce: 0.97, drag: 0.93, grip: [0.988, 0.992], brakes: 1.03, wear: 0.94 },
  /** Potência e reta. */
  carmim: { power: 1.03, mass: 1.01, downforce: 0.98, drag: 0.97, grip: [0.99, 0.99], brakes: 1, wear: 1 },
  /** Tração nas curvas lentas e freada. Com mais aderência no carro todo, paga com arrasto na reta; dar mais só à traseira fazia o piloto muito difícil sair da pista. */
  vespera: { power: 1, mass: 0.99, downforce: 0.99, drag: 1.1, grip: [1.02, 1.02], brakes: 1.02, wear: 1 },
};

function variant(id: keyof typeof GT3_TRAITS): CarModel {
  const { power, mass, downforce, drag, grip, brakes, wear } = GT3_TRAITS[id], abs = Math.min(FULL_ABS, ABS * brakes);
  const spec: CarSpec = {
    ...GT3, id, mass: GT3.mass * mass,
    engine: { ...GT3.engine, peakTorque: GT3.engine.peakTorque * power },
    aero: { ...GT3.aero, downforce: GT3.aero.downforce * downforce, drag: GT3.aero.drag * drag },
    tyre: { ...GT3.tyre, front: GT3.tyre.front * grip[0], rear: GT3.tyre.rear * grip[1], wear },
    brakes: { front: GT3.brakes.front * brakes, rear: GT3.brakes.rear * brakes, abs: [abs, abs] },
  };
  return carModel({ ...spec, topSpeed: (GT3.topSpeed * levelSpeed(spec)) / levelSpeed(GT3) });
}

export const CARS: Record<CarId, CarModel> = {
  gt3: carModel(GT3), velkaro: variant('velkaro'), lacerta: variant('lacerta'), carmim: variant('carmim'), vespera: variant('vespera'), trovao: carModel(TROVAO), solenne: carModel(SOLENNE), bravor: carModel(BRAVOR), agata: carModel(AGATA), faisca: carModel(FAISCA),
};
