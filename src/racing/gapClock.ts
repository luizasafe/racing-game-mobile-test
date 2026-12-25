// Diferença em segundos entre dois carros, como na TV: quanto tempo faz que o da
// frente passou pelo ponto onde o de trás está agora. Não pula nas freadas, como
// aconteceria dividindo a distância pela velocidade.

/** Guarda os últimos minutos de cada carro: passa de uma volta com folga. */
const KEEP_SECONDS = 240;

export class GapClock {
  private time: number[] = [];
  private meters: number[] = [];

  /** Os metros só crescem aqui; um carro que volta (ré, resgate) não reescreve o passado. */
  record(now: number, meters: number) {
    const count = this.meters.length;
    if (count && meters <= this.meters[count - 1]) return;
    this.time.push(now);
    this.meters.push(meters);
    while (now - this.time[0] > KEEP_SECONDS) { this.time.shift(); this.meters.shift(); }
  }

  /** Apaga o que aconteceu depois de `now`. */
  rewind(now: number) {
    while (this.time.length && this.time[this.time.length - 1] > now) { this.time.pop(); this.meters.pop(); }
  }

  /** Há quanto tempo este carro passou por `meters`; `null` se isso não foi visto. */
  since(now: number, meters: number): number | null {
    const count = this.meters.length;
    if (!count || meters < this.meters[0] || meters > this.meters[count - 1]) return null;
    let low = 0, high = count - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.meters[middle] < meters) low = middle + 1;
      else high = middle;
    }
    if (!low) return now - this.time[0];
    const share = (meters - this.meters[low - 1]) / (this.meters[low] - this.meters[low - 1]);
    return now - (this.time[low - 1] + (this.time[low] - this.time[low - 1]) * share);
  }
}
