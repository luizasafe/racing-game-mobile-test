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

/**
 * O computador acompanha a tela, que pode ter 144 Hz: a cena é a mesma do celular, e
 * só muda o que quase não pesa por quadro, como a nitidez das texturas.
 */
export const QUALITY = IS_COMPUTER
  ? { anisotropy: 16, mirrorDensity: 1800 }
  : { anisotropy: 8, mirrorDensity: 1100 };
