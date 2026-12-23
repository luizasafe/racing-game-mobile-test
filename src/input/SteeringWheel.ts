/** Arrasto, em pixels para cada lado, que leva o volante ao fim do curso. */
const FULL_DRAG = 80;
/** Giro desenhado na tela no fim do curso, em graus. */
const FULL_TURN = 120;
/** Maior que 1: mais fino perto do centro, sem perder o fim do curso. */
const CURVE = 1.4;
/** Velocidade de retorno ao centro quando o piloto solta. */
const RETURN_RATE = 14;

const WHEEL_ART = `<svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round">
  <path d="M22 24C36 11 84 11 98 24c13 14 15 42 5 63-5 10-14 16-23 14-6-2-9-9-20-9s-14 7-20 9c-9 2-18-4-23-14C7 66 9 38 22 24Z" stroke-width="10" stroke-linejoin="round"/>
  <path d="M15 58h29M76 58h29M60 76v16" stroke-width="7"/>
  <rect x="42" y="45" width="36" height="31" rx="9" stroke-width="4"/>
  <path d="M60 10v11" stroke="#e4bd70" stroke-width="8"/>
</svg>`;

/** Volante na tela: segurar e arrastar para os lados. Solto, volta ao centro. */
export class SteeringWheel {
  readonly element = document.createElement('div');
  private readonly face = document.createElement('span');
  private pointer: number | null = null;
  private startX = 0;
  private startPosition = 0;
  /** De -1 (esquerda) a 1 (direita). */
  private position = 0;
  private last = performance.now();

  constructor(private readonly onGrab: () => void) {
    this.element.className = 'steering-wheel';
    this.element.setAttribute('role', 'slider');
    this.element.setAttribute('aria-label', 'Volante');
    this.face.innerHTML = WHEEL_ART;
    this.element.appendChild(this.face);

    // Toques vêm pelos eventos de touch, que o Safari entrega mesmo com o
    // outro polegar no freio; o mouse serve para testar no computador.
    this.element.addEventListener('touchstart', (event) => {
      const touch = event.changedTouches[0];
      this.grab(touch.identifier, touch.clientX);
    }, { passive: true });
    this.element.addEventListener('touchmove', (event) => {
      for (const touch of event.changedTouches) this.drag(touch.identifier, touch.clientX);
    }, { passive: true });
    const lift = (event: TouchEvent) => {
      for (const touch of event.changedTouches) this.release(touch.identifier);
    };
    this.element.addEventListener('touchend', lift, { passive: true });
    this.element.addEventListener('touchcancel', lift, { passive: true });
    this.element.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'mouse') return;
      this.element.setPointerCapture(event.pointerId);
      this.grab(-1, event.clientX);
    });
    this.element.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') this.drag(-1, event.clientX);
    });
    this.element.addEventListener('lostpointercapture', (event) => {
      if (event.pointerType === 'mouse') this.release(-1);
    });
    this.element.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  private grab(id: number, x: number) {
    if (this.pointer !== null) return;
    this.pointer = id;
    this.startX = x;
    // Pegar o volante ainda virado continua de onde ele está.
    this.startPosition = this.position;
    this.element.classList.add('is-active');
    this.onGrab();
  }

  private drag(id: number, x: number) {
    if (id !== this.pointer) return;
    this.position = Math.max(-1, Math.min(1, this.startPosition + (x - this.startX) / FULL_DRAG));
    this.draw();
  }

  private release(id: number) {
    if (id !== this.pointer) return;
    this.pointer = null;
    this.element.classList.remove('is-active');
  }

  private draw() {
    this.face.style.transform = `rotate(${(this.position * FULL_TURN).toFixed(1)}deg)`;
  }

  /** Chamado a cada quadro; devolve o comando de direção. */
  read() {
    const now = performance.now();
    const delta = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.pointer === null && this.position !== 0) {
      this.position *= Math.exp(-RETURN_RATE * delta);
      if (Math.abs(this.position) < 0.005) this.position = 0;
      this.draw();
    }
    return Math.sign(this.position) * Math.abs(this.position) ** CURVE;
  }

  reset() {
    this.pointer = null;
    this.position = 0;
    this.element.classList.remove('is-active');
    this.draw();
  }
}
