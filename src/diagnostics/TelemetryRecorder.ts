import type { DrivingInput, VehicleState } from '../physics/VehicleBody';
import type { LapSnapshot } from '../racing/LapTimer';
import { formatLapTime } from '../racing/LapTimer';
import type { Track } from '../tracks/Track';

// Relatório curto de uma volta, para colar na conversa pelo celular.
// Fica só na memória: nada de sessões antigas misturadas.

export interface TelemetryMetadata {
  version: string;
  commitId: string;
}

export interface FrameInfo {
  /** Tempo real desde o quadro anterior. */
  frameMs: number;
  state: VehicleState;
  input: DrivingInput;
  lap: LapSnapshot;
  steeringMode: 'toque' | 'volante' | 'giroscópio' | 'controle' | 'teclado' | 'mouse';
  /** Ajudas de pilotagem ligadas agora. */
  assists: string[];
  /** Pista molhada. */
  wet: boolean;
}

/** Trecho de pista de cada linha do relatório, em metros. */
const BIN_METERS = 50;
const MAX_BINS = 300;
/** Perda de velocidade em 100 ms que só uma batida causa (mais que o dobro da freada). */
const HIT_KMH = 15;

interface Bin {
  meters: number;
  entryKmh: number;
  /** Marcha na entrada: -1 é ré; 0 quando o carro não tem câmbio. */
  gear: number;
  minKmh: number;
  ms: number;
  frames: number;
  gasMs: number;
  brakeMs: number;
  steerSum: number;
  /** Maior afastamento do centro: ±100 é a borda do asfalto, positivo à esquerda. */
  side: number;
}

interface Attempt {
  bins: Bin[];
  frameTimes: number[];
  ms: number;
  meterKmhMs: number;
  maxKmh: number;
  splits: number[];
  offCount: number;
  offMs: number;
  hits: number;
  steeringMode: FrameInfo['steeringMode'];
  /** Toda ajuda ligada em algum momento da volta. */
  assists: Set<string>;
  wet: boolean;
}

const emptyAttempt = (): Attempt => ({
  bins: [], frameTimes: [], ms: 0, meterKmhMs: 0, maxKmh: 0, splits: [],
  offCount: 0, offMs: 0, hits: 0, steeringMode: 'toque', assists: new Set(), wet: false,
});

export class TelemetryRecorder {
  /** Chamado a cada volta completa, com o resumo dela. */
  onLap: ((lap: { lapMs: number }) => void) | null = null;
  private current = emptyAttempt();
  private finished: (Attempt & { lap: number; lapMs: number }) | null = null;
  private lap = 0;
  private node = 0;
  private offTrack = false;
  private speedWindow: { ms: number; kmh: number }[] = [];
  private hitCooldownMs = 0;

  constructor(private readonly metadata: TelemetryMetadata, private readonly track: Track) {
    try {
      // Sessão gravada pelas versões antigas: não é mais usada e ocupa espaço.
      localStorage.removeItem('racing-lab-telemetry-v1');
    } catch {
      // Armazenamento indisponível.
    }
  }

  /** Descarta a tentativa em andamento; a última volta completa continua guardada. */
  restart() {
    this.current = emptyAttempt();
    this.lap = 0;
    this.offTrack = false;
    this.speedWindow = [];
  }

  /** Guarda o ponto da gravação, para o flashback; ao voltar, o que veio depois é cortado. */
  remember(): () => void {
    const { current, finished, lap, node, offTrack } = this;
    const { bins, frameTimes, splits, ...totals } = current;
    const last = bins.at(-1), lengths = [bins.length, frameTimes.length, splits.length], lastBin = last && { ...last };
    return () => {
      Object.assign(this, { current, finished, lap, node, offTrack, speedWindow: [] });
      Object.assign(current, totals);
      [bins, frameTimes, splits].forEach((list, i) => { list.length = Math.min(list.length, lengths[i]); });
      if (lastBin) bins[bins.length - 1] = { ...lastBin };
    };
  }

  frame({ frameMs, state, input, lap, steeringMode, assists, wet }: FrameInfo) {
    // Voltar do aparelho bloqueado ou de outro app não é travada do jogo.
    if (frameMs <= 0 || frameMs > 1000) return;
    if (lap.lap !== this.lap) {
      // Cruzou a linha: guarda a volta que terminou e começa outra do zero.
      if (this.lap > 0 && lap.lap === this.lap + 1 && lap.lastLapMs !== null) {
        this.finished = { ...this.current, lap: this.lap, lapMs: lap.lastLapMs };
        this.onLap?.(this.finished);
      }
      this.current = emptyAttempt();
      this.speedWindow = [];
      this.offTrack = false;
      this.lap = lap.lap;
    }

    const attempt = this.current;
    const kmh = Math.abs(state.speedKmh);
    // Parado antes de sair não conta.
    if (attempt.ms === 0 && this.lap === 0 && kmh < 1 && !input.accelerate) return;

    const { nodes, spacing } = this.track;
    const { x, z } = state.position;
    this.node = this.nearestNode(x, z);
    const node = nodes[this.node];
    const lateral = (x - node.x) * node.tz - (z - node.z) * node.tx;
    const side = (lateral / (lateral >= 0 ? node.left : node.right)) * 100;

    attempt.ms += frameMs;
    attempt.frameTimes.push(frameMs);
    attempt.meterKmhMs += kmh * frameMs;
    attempt.maxKmh = Math.max(attempt.maxKmh, kmh);
    attempt.steeringMode = steeringMode;
    attempt.wet = wet;
    assists.forEach((name) => attempt.assists.add(name));
    while (attempt.splits.length < lap.checkpoint) attempt.splits.push(lap.elapsedMs);

    const off = Math.abs(side) > 100;
    if (off) {
      attempt.offMs += frameMs;
      if (!this.offTrack) attempt.offCount++;
    }
    this.offTrack = off;

    this.hitCooldownMs -= frameMs;
    this.speedWindow.push({ ms: frameMs, kmh });
    let span = this.speedWindow.reduce((sum, item) => sum + item.ms, 0);
    while (this.speedWindow.length > 2 && span - this.speedWindow[0].ms >= 100) span -= this.speedWindow.shift()!.ms;
    if (this.hitCooldownMs <= 0 && this.speedWindow[0].kmh - kmh > HIT_KMH) {
      attempt.hits++;
      this.hitCooldownMs = 1000;
    }

    const meters = Math.floor((this.node * spacing) / BIN_METERS) * BIN_METERS;
    let bin = attempt.bins.at(-1);
    if (!bin || bin.meters !== meters) {
      if (attempt.bins.length >= MAX_BINS) attempt.bins.shift();
      bin = { meters, entryKmh: kmh, gear: state.drivetrain?.gear ?? 0, minKmh: kmh, ms: 0, frames: 0, gasMs: 0, brakeMs: 0, steerSum: 0, side };
      attempt.bins.push(bin);
    }
    bin.ms += frameMs;
    bin.frames++;
    bin.minKmh = Math.min(bin.minKmh, kmh);
    // O freio conta tanto o pedal do piloto quanto o da ajuda.
    const braking = input.brake || (input.assist?.brake ?? 0) > 0.1;
    if (input.accelerate && !braking) bin.gasMs += frameMs;
    if (braking) bin.brakeMs += frameMs;
    bin.steerSum += (input.steering ?? Number(input.right) - Number(input.left)) * frameMs;
    if (Math.abs(side) > Math.abs(bin.side)) bin.side = side;
  }

  /** Procura perto do nó anterior; só varre a pista toda se o carro saltou (reinício). */
  private nearestNode(x: number, z: number) {
    const { nodes } = this.track;
    const search = (from: number, count: number) => {
      let best = from, distance = Infinity;
      for (let i = 0; i < count; i++) {
        const index = (from + i + nodes.length) % nodes.length;
        const d = Math.hypot(nodes[index].x - x, nodes[index].z - z);
        if (d < distance) { distance = d; best = index; }
      }
      return { best, distance };
    };
    const near = search(this.node - 15, 31);
    return near.distance < 30 ? near.best : search(0, nodes.length).best;
  }

  /** Uma linha para a tela: o que o botão de copiar vai levar. */
  getSummary() {
    if (this.finished) return `Pronto: volta ${this.finished.lap} em ${formatLapTime(this.finished.lapMs)}.`;
    return this.current.ms > 0
      ? 'Volta em andamento. Complete-a para o relatório completo.'
      : 'Dê uma volta completa e volte aqui para copiar.';
  }

  /** `device` são linhas sobre o aparelho, montadas por quem conhece a tela. */
  export(device: string[]) {
    const attempt = this.finished ?? this.current;
    const seconds = (ms: number) => (ms / 1000).toFixed(1);
    const header = [`RACING LAB v${this.metadata.version} (${this.metadata.commitId}) · relatório de volta`, ...device];
    if (attempt.ms === 0) return [...header, 'Sem pilotagem gravada ainda.'].join('\n');

    const sorted = [...attempt.frameTimes].sort((a, b) => a - b);
    const worst1 = sorted[Math.floor((sorted.length - 1) * 0.99)];
    const splits = this.finished
      ? [...attempt.splits, this.finished.lapMs].map((t, i, all) => seconds(t - (all[i - 1] ?? 0)))
      : [];

    return [
      ...header,
      this.finished
        ? `Volta ${this.finished.lap} completa: ${formatLapTime(this.finished.lapMs)} · setores ${splits.join(' / ')} s`
        : `Volta INCOMPLETA: ${seconds(attempt.ms)} s gravados`,
      `FPS: média ${Math.round((attempt.frameTimes.length * 1000) / attempt.ms)} · 1% pior ${Math.round(1000 / worst1)} · quadro mais lento ${Math.round(sorted.at(-1)!)} ms · acima de 33 ms: ${attempt.frameTimes.filter((t) => t > 33.4).length}`,
      `km/h: média ${Math.round(attempt.meterKmhMs / attempt.ms)} · máx ${Math.round(attempt.maxKmh)} · saídas da pista ${attempt.offCount} (${seconds(attempt.offMs)} s) · batidas ${attempt.hits} · direção ${attempt.steeringMode} · ajudas: ${[...attempt.assists].join(' e ') || 'nenhuma'} · pista ${attempt.wet ? 'molhada (chuva)' : 'seca'}`,
      `A cada ${BIN_METERS} m: metro,km/h entrada,km/h mín,marcha,%acel,%freio,volante(-esq +dir),lado(±100=borda, +esq),fps`,
      ...attempt.bins.map((b) => [
        b.meters,
        Math.round(b.entryKmh),
        Math.round(b.minKmh),
        b.gear,
        Math.round((b.gasMs / b.ms) * 100),
        Math.round((b.brakeMs / b.ms) * 100),
        Math.round((b.steerSum / b.ms) * 100),
        Math.round(b.side),
        Math.round((b.frames * 1000) / b.ms),
      ].join(',')),
    ].join('\n');
  }
}
