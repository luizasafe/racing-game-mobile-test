/**
 * Camada do que os retrovisores não mostram: o interior, as peças da frente do
 * próprio carro, a linha de frenagem e a grama miúda. A câmera principal vê tudo.
 */
export const NOT_IN_MIRRORS = 1;
/** O que só os retrovisores desenham: o circuito dividido em regiões. */
export const ONLY_IN_MIRRORS = 2;
/** A lateral e a asa do próprio carro, que os retrovisores sobrepõem à imagem da pista. */
export const OWN_BODY = 3;
