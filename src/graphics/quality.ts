// O jogo reconhece se está num celular (ou tablet) ou num computador e escolhe os gráficos.
// Para comparar, dá para forçar pelo endereço: ?graficos=celular ou ?graficos=computador.

function detectComputer() {
  const chosen = new URLSearchParams(window.location.search).get('graficos');
  if (chosen === 'computador' || chosen === 'celular') return chosen === 'computador';
  const { userAgent, maxTouchPoints } = navigator;
  if (/iPhone|iPad|iPod|Android|Mobile/.test(userAgent)) return false;
  // O iPad se apresenta como Mac; a tela de toque o entrega.
  return !(/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

export const IS_COMPUTER = detectComputer();

export interface Quality {
  /** Lado do mapa de sombra, em pontos, e a área que ele cobre, em metros para cada lado. */
  shadowMap: number;
  shadowReach: number;
  shadowAhead: number;
  /** Nitidez das texturas vistas de lado, como o asfalto ao longe. */
  anisotropy: number;
  trees: number;
  tuftsPerMeter: number;
  /** Distância em que os tufos de grama começam a encolher e em que somem. */
  tuftFade: readonly [number, number];
  /** Escala do desenho da pintura: carro do jogador e adversário. */
  liveryDetail: number;
  rivalLiveryDetail: number;
  mirrors: {
    /** Pontos por metro de vidro. */
    density: number;
    /** Quantos dos três retrovisores são redesenhados por quadro. */
    perFrame: number;
    /** Até onde eles enxergam, em metros. */
    far: number;
  };
}

/** Celular: medido para o iPhone 14, com 30 FPS de mínimo. */
const PHONE: Quality = {
  shadowMap: 2048, shadowReach: 62, shadowAhead: 40,
  anisotropy: 8, trees: 900, tuftsPerMeter: 3.4, tuftFade: [38, 72],
  liveryDetail: 1, rivalLiveryDetail: 0.5,
  mirrors: { density: 1100, perFrame: 1, far: 320 },
};

/** Computador: mira 60 FPS ou mais. */
const COMPUTER: Quality = {
  shadowMap: 4096, shadowReach: 92, shadowAhead: 62,
  anisotropy: 16, trees: 1700, tuftsPerMeter: 5, tuftFade: [70, 125],
  liveryDetail: 2, rivalLiveryDetail: 1,
  mirrors: { density: 2400, perFrame: 3, far: 900 },
};

export const QUALITY = IS_COMPUTER ? COMPUTER : PHONE;
