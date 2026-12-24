// Ficha mecânica de cada carro. A física (`Gt3Vehicle`) é uma só; o que muda
// de um carro para outro são estes números e o eixo que recebe o motor.

const GRAVITY = 9.81;

export type CarId = 'gt3' | 'trovao';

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
  };
  aero: { downforce: number; drag: number; balanceZ: number };
  engine: {
    peakTorque: number; efficiency: number; idle: number; launch: number; redline: number;
    shiftUp: number; shiftDown: number;
    /** Abaixo deste giro o modo manual reduz sozinho. */
    stall: number;
    /** Freio-motor em Nm: fixo e por radiano por segundo. */
    friction: [number, number];
    curve: number[][];
  };
  gearTops: number[];
  shiftSeconds: number;
  /** Força máxima por roda, em N. */
  brakes: { front: number; rear: number };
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
    peakTorque: 650, efficiency: 0.9, idle: 1100, launch: 4000, redline: 7700, shiftUp: 7500, shiftDown: 6000, stall: 2000, friction: [35, 0.009],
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
    stall: 1400, friction: [12, 0.03],
    curve: [[900, 0.62], [2000, 0.85], [3400, 1], [4500, 0.97], [5600, 0.885], [6200, 0.78], [6500, 0.68], [6700, 0]],
  },
  gearTops: [52, 90, 129, 168, 208],
  shiftSeconds: 0.2,
  brakes: { front: 4900, rear: 2000 },
  maxSteer: 0.5,
  topSpeed: 190,
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Quanto do limite teórico dos pneus o carro sustenta na prática. */
const USABLE_GRIP = 0.87;

/** A ficha de um carro com tudo o que se calcula a partir dela. */
export type CarModel = ReturnType<typeof carModel>;

function carModel(spec: CarSpec) {
  const { mass, tyre, aero, engine, suspension, wheelbase, halfTrack } = spec;
  const staticLoad = (mass * GRAVITY) / 4;
  /** Curso com o carro parado: referência para o desenho das rodas. */
  const staticCompression = staticLoad / suspension.spring;
  /** Radianos do motor por metro percorrido, em cada marcha. */
  const gearing = spec.gearTops.map((kmh) => (engine.redline * Math.PI) / 30 / (kmh / 3.6));
  const gripAt = (speed: number, grip = 1) =>
    grip * tyre.front * USABLE_GRIP * (GRAVITY + (aero.downforce * speed * speed) / mass);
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
        Math.min(gripAt(speed, grip), (2 * (spec.brakes.front + spec.brakes.rear)) / mass) + dragAt(speed),
    },
  };
}

export const CARS: Record<CarId, CarModel> = { gt3: carModel(GT3), trovao: carModel(TROVAO) };
