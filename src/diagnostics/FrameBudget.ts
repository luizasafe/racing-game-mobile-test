/** Um quadro medido a cada tantos: ímpar, para pegar quadros com e sem retrovisor. */
const SAMPLE_EVERY = 7;
const HISTORY = 40;
/** Medidas necessárias para confiar no tempo da placa de vídeo. */
const ENOUGH = 8;
/** Fração do intervalo entre quadros a partir da qual o trabalho é o que limita. */
const BUSY = 0.7;

interface TimerExtension { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

/**
 * Mede quanto o processador e a placa de vídeo trabalham em cada quadro, para dizer o
 * que segura o FPS: o próprio jogo, ou a tela e o navegador. A medida da placa de vídeo
 * só existe em alguns navegadores, como o Chrome no computador.
 */
export class FrameBudget {
  private readonly gl: WebGL2RenderingContext;
  private readonly timer: TimerExtension | null;
  private query: WebGLQuery | null = null;
  private measuring = false;
  private frame = 0;
  private started = 0;
  private readonly cpu: number[] = [];
  private readonly gpu: number[] = [];
  private readonly intervals: number[] = [];

  constructor(context: WebGLRenderingContext | WebGL2RenderingContext) {
    this.gl = context as WebGL2RenderingContext;
    this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
  }

  private keep(list: number[], value: number) {
    list.push(value);
    if (list.length > HISTORY) list.shift();
  }

  /** No começo do trabalho do quadro. */
  begin(frameMs: number) {
    this.started = performance.now();
    if (frameMs > 0 && frameMs < 250) this.keep(this.intervals, frameMs);
    const { gl, timer } = this;
    if (!timer) return;
    if (this.query && !this.measuring && gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) {
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) this.keep(this.gpu, gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(this.query);
      this.query = null;
    }
    if (!this.query && this.frame++ % SAMPLE_EVERY === 0) {
      this.query = gl.createQuery();
      if (!this.query) return;
      gl.beginQuery(timer.TIME_ELAPSED_EXT, this.query);
      this.measuring = true;
    }
  }

  /** Depois do último desenho do quadro. */
  end() {
    if (this.measuring) {
      this.gl.endQuery(this.timer!.TIME_ELAPSED_EXT);
      this.measuring = false;
    }
    this.keep(this.cpu, performance.now() - this.started);
  }

  /** Tempo da placa de vídeo por quadro, em ms, ou null enquanto não há medidas. */
  get graphicsMs() {
    return this.gpu.length < ENOUGH ? null : middle(this.gpu);
  }

  /** Descarta as medidas da placa de vídeo, que mudam junto com a resolução. */
  forget() {
    this.gpu.length = 0;
  }

  read() {
    const cpu = middle(this.cpu), gpu = this.gpu.length ? middle(this.gpu) : null, interval = middle(this.intervals);
    const verdict = !interval ? 'medindo…'
      : gpu !== null && gpu > interval * BUSY && gpu >= cpu ? 'placa de vídeo'
      : cpu > interval * BUSY ? 'processador'
      : gpu === null ? 'tela, navegador ou placa de vídeo' : 'tela ou navegador';
    return { cpu, gpu, verdict };
  }

  /** Uma linha para o painel e para o relatório. */
  summary() {
    const { cpu, gpu, verdict } = this.read();
    return `processador ${cpu.toFixed(1)} ms, placa de vídeo ${gpu === null ? 'sem medida' : `${gpu.toFixed(1)} ms`}, limite: ${verdict}`;
  }

  /** Nome da placa de vídeo que o navegador escolheu, quando ele conta. */
  get graphicsCard() {
    const info = this.gl.getExtension('WEBGL_debug_renderer_info');
    return String(this.gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : this.gl.RENDERER));
  }
}
