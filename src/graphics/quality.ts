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

/** Nitidez das texturas vistas de lado, igual em todos os níveis. */
export const ANISOTROPY = 8;

export type QualityLevel = 'low' | 'medium' | 'high';

export interface Quality {
  /** Pontos desenhados por ponto da tela, do mais leve ao mais nítido, e por qual começar. */
  resolutions: readonly number[];
  firstResolution: number;
  /** Lado do mapa de sombras, em pontos. */
  shadowMap: number;
  mirrorWidth: number;
  /** Retrovisores redesenhados com menos frequência. */
  slowMirrors: boolean;
  /** Até onde a grama alta aparece, em relação ao alto; 0 tira. */
  grassReach: number;
}

/** Nitidez natural da tela do computador, até 2x. */
const NATIVE = Math.min(Math.max(1, window.devicePixelRatio), 2);
const native = (...scales: number[]) => scales.map((scale) => scale * NATIVE);

/**
 * O alto é o padrão, e os outros aliviam a partir dele. No computador a cena é a mesma
 * do celular: ele acompanha a tela, que pode ter 144 Hz, muitas vezes com vídeo
 * integrado ao processador.
 */
export const QUALITIES: Record<QualityLevel, Quality> = {
  low: {
    resolutions: IS_COMPUTER ? native(0.45, 0.55, 0.65) : [1, 1.25, 1.5],
    firstResolution: 2, shadowMap: 1024, mirrorWidth: 320, slowMirrors: true, grassReach: 0,
  },
  medium: {
    resolutions: IS_COMPUTER ? native(0.55, 0.65, 0.75, 0.85) : [1.25, 1.5, 1.75],
    firstResolution: IS_COMPUTER ? 3 : 2, shadowMap: 1536, mirrorWidth: IS_COMPUTER ? 512 : 448, slowMirrors: false, grassReach: 0.65,
  },
  high: {
    resolutions: IS_COMPUTER ? native(0.55, 0.65, 0.75, 0.85, 1) : [1.25, 1.5, 1.75, 2, 2.25],
    firstResolution: IS_COMPUTER ? 4 : 3, shadowMap: 2048, mirrorWidth: IS_COMPUTER ? 640 : 512, slowMirrors: false, grassReach: 1,
  },
};
