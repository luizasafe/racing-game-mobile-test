import './LayoutEditor.css';
import { IS_COMPUTER } from '../graphics/quality';

// "Editar layout": o jogador arrasta e redimensiona o que está na tela. Cada peça
// guarda o lugar (fração da tela) e o tamanho, separado para celular e computador.
// Quem não foi mexido fica onde o CSS põe.

interface Item {
  id: string;
  label: string;
  element: HTMLElement;
  /** Prende pelo canto de cima à esquerda (o painel cresce para baixo); o resto, pelo centro. */
  corner: boolean;
}
interface Placement { x?: number; y?: number; size?: number }

const STORAGE_KEY = `racing-lab-layout-v1-${IS_COMPUTER ? 'computer' : 'phone'}`;
const MIN_SIZE = 0.6, MAX_SIZE = 1.6, STEP = 0.1;

/**
 * As peças que podem mudar de lugar: [chave, nome na tela, seletor]. Um botão novo na
 * pista entra aqui. No automático as setas são só o desenho: o toque vale na metade toda.
 */
const PIECES: readonly (readonly [string, string, string])[] = [
  ['panel', 'Painel de voltas', '.lap-display'],
  ['map', 'Mapa', '.track-map'],
  ['tyres', 'Pneus e freios', '.tyre-panel'],
  ['radar', 'Radar', '.speed-trap'],
  ['proximity', 'Radar de carros', '.proximity-radar'],
  ['flashback', 'Flashback', '.flashback-button'],
  ['mirror', 'Retrovisor', '.mirror-button'],
  ['speed', 'Velocímetro', '.drive-cluster'],
  ['wheel', 'Volante', '.steering-wheel'],
  ['zone-left', 'Seta esquerda', '.steer-zone.drive-left span'],
  ['zone-right', 'Seta direita', '.steer-zone.drive-right span'],
  ['auto-brake-left', 'Freio esquerdo', '.corner-pedals .left-brake'],
  ['auto-brake', 'Freio direito', '.corner-pedals .drive-brake:not(.left-brake)'],
  ['left', 'Virar à esquerda', '.steering-cluster .drive-left'],
  ['right', 'Virar à direita', '.steering-cluster .drive-right'],
  ['brake', 'Freio', '.pedal-cluster .drive-brake'],
  ['accelerate', 'Acelerador', '.pedal-cluster .drive-accelerate'],
];

export class LayoutEditor {
  open = false;
  private saved: Record<string, Placement> = {};
  private readonly items: Item[] = [];
  private readonly overlay = document.createElement('div');
  private readonly boxes = new Map<Item, HTMLElement>();
  private readonly name: HTMLElement;
  private selected: Item | null = null;
  /** Dedo (ou mouse) que está arrastando, e a distância dele até o ponto preso da peça. */
  private grip: { pointer: number; dx: number; dy: number } | null = null;

  constructor(private readonly scene: HTMLElement, private readonly onClose: () => void) {
    for (const [id, label, selector] of PIECES) {
      const element = scene.querySelector<HTMLElement>(selector);
      if (element) this.items.push({ id, label, element, corner: id === 'panel' });
    }
    try { this.saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {}; } catch { /* começa no padrão */ }

    this.overlay.className = 'layout-editor';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `<div class="layout-toolbar">
        <p><strong></strong><span>Arraste para mover. Toque em uma peça para mudar o tamanho. Este quadro também se arrasta.</span></p>
        <div>
          <button type="button" data-smaller aria-label="Diminuir">−</button>
          <button type="button" data-bigger aria-label="Aumentar">+</button>
          <button type="button" data-restore>RESTAURAR PADRÃO</button>
          <button type="button" data-done>PRONTO</button>
        </div>
      </div>`;
    this.name = this.overlay.querySelector('strong')!;
    const button = (name: string) => this.overlay.querySelector<HTMLButtonElement>(`[data-${name}]`)!;
    button('smaller').addEventListener('click', () => this.resize(-STEP));
    button('bigger').addEventListener('click', () => this.resize(STEP));
    button('restore').addEventListener('click', () => {
      this.saved = {};
      this.save();
      this.apply();
    });
    button('done').addEventListener('click', () => this.close());
    this.overlay.addEventListener('pointerdown', (event) => this.grab(event));
    this.overlay.addEventListener('pointermove', (event) => this.drag(event));
    const drop = (event: PointerEvent) => {
      if (event.pointerId !== this.grip?.pointer) return;
      this.grip = null;
      this.save();
    };
    this.overlay.addEventListener('pointerup', drop);
    this.overlay.addEventListener('pointercancel', drop);
    scene.append(this.overlay);
    movable(this.overlay.querySelector('.layout-toolbar')!);

    // Modo de direção, controle de videogame, câmera e giro da tela mudam o lugar
    // de fábrica das peças: a escolha do jogador é reposta a cada mudança dessas.
    // Os contornos também mudam de classe: esses avisos não contam, senão não para mais.
    // O mesmo vale para quem regrava o mesmo valor a cada quadro.
    new MutationObserver((changes) => {
      const changed = changes.some(({ target, attributeName, oldValue }) => !this.overlay.contains(target)
        && (target as Element).getAttribute(attributeName!) !== oldValue);
      if (changed) this.apply();
    }).observe(scene, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'hidden'] });
    const sizes = new ResizeObserver(() => this.apply());
    sizes.observe(scene);
    for (const { element } of this.items) sizes.observe(element);
  }

  show() {
    this.open = true;
    this.selected = null;
    this.overlay.hidden = false;
    this.scene.classList.add('is-editing-layout');
    this.apply();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.grip = null;
    this.overlay.hidden = true;
    this.scene.classList.remove('is-editing-layout');
    this.onClose();
  }

  /** O velocímetro de dentro do carro é outra caixa, com lugar próprio. */
  private key({ id, element }: Item) {
    return element.classList.contains('is-inside') ? `${id}-inside` : id;
  }

  /** A tela sem as margens do recorte da câmera: nenhuma peça vai parar embaixo dele. */
  private safeArea() {
    const { left, top, width, height } = this.scene.getBoundingClientRect(), style = getComputedStyle(this.scene);
    const inset = (side: string) => parseFloat(style.getPropertyValue(`--safe-${side}`)) || 0;
    return new DOMRect(left + inset('left'), top, width - inset('left') - inset('right'), height);
  }

  private apply() {
    const area = this.safeArea();
    for (const item of this.items) this.place(item, area);
    if (this.open) this.drawBoxes(this.scene.getBoundingClientRect());
  }

  private place(item: Item, area: DOMRect) {
    const { element, corner } = item;
    const placement = this.saved[this.key(item)];
    element.style.translate = '';
    element.style.scale = placement?.size ? `calc(var(--base-scale, 1) * ${placement.size})` : '';
    element.style.transformOrigin = placement && corner ? '0 0' : '';
    if (!placement) return;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !area.width) return;
    const offsetX = corner ? 0 : rect.width / 2, offsetY = corner ? 0 : rect.height / 2;
    const fromX = rect.left - area.left + offsetX, fromY = rect.top - area.top + offsetY;
    // Nunca sai da tela, mesmo em um aparelho menor ou com a peça aumentada.
    const x = clamp(placement.x === undefined ? fromX : placement.x * area.width, offsetX, area.width - rect.width + offsetX);
    const y = clamp(placement.y === undefined ? fromY : placement.y * area.height, offsetY, area.height - rect.height + offsetY);
    element.style.translate = `${(x - fromX).toFixed(1)}px ${(y - fromY).toFixed(1)}px`;
  }

  /** Um contorno sobre cada peça que está na tela agora. */
  private drawBoxes(area: DOMRect) {
    for (const item of this.items) {
      let box = this.boxes.get(item);
      if (!box) {
        box = document.createElement('div');
        box.className = 'layout-box';
        this.boxes.set(item, box);
        this.overlay.prepend(box);
      }
      const rect = item.element.getBoundingClientRect();
      box.hidden = !rect.width || getComputedStyle(item.element).visibility === 'hidden';
      box.style.left = `${rect.left - area.left}px`;
      box.style.top = `${rect.top - area.top}px`;
      box.style.width = `${rect.width}px`;
      box.style.height = `${rect.height}px`;
      box.classList.toggle('is-selected', item === this.selected);
    }
    if (this.selected && this.boxes.get(this.selected)!.hidden) this.selected = null;
    const size = this.selected ? this.saved[this.key(this.selected)]?.size ?? 1 : 1;
    this.name.textContent = this.selected ? `${this.selected.label} · ${Math.round(size * 100)}%` : 'EDITAR LAYOUT';
    for (const button of this.overlay.querySelectorAll<HTMLButtonElement>('[data-smaller], [data-bigger]')) {
      button.disabled = !this.selected;
    }
  }

  private grab(event: PointerEvent) {
    if ((event.target as Element).closest('.layout-toolbar') || this.grip) return;
    event.preventDefault();
    const { clientX: x, clientY: y } = event;
    // Entre peças sobrepostas, vale a menor: a maior ainda tem onde ser pega.
    let found: Item | null = null, best = Infinity;
    for (const [item, box] of this.boxes) {
      if (box.hidden) continue;
      const rect = box.getBoundingClientRect();
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue;
      if (rect.width * rect.height < best) { best = rect.width * rect.height; found = item; }
    }
    this.selected = found;
    if (found) {
      const rect = found.element.getBoundingClientRect();
      this.grip = {
        pointer: event.pointerId,
        dx: x - rect.left - (found.corner ? 0 : rect.width / 2),
        dy: y - rect.top - (found.corner ? 0 : rect.height / 2),
      };
      this.overlay.setPointerCapture(event.pointerId);
    }
    this.apply();
  }

  private drag(event: PointerEvent) {
    if (!this.selected || event.pointerId !== this.grip?.pointer) return;
    const area = this.safeArea();
    const key = this.key(this.selected);
    this.saved[key] = {
      ...this.saved[key],
      x: clamp((event.clientX - this.grip.dx - area.left) / area.width, 0, 1),
      y: clamp((event.clientY - this.grip.dy - area.top) / area.height, 0, 1),
    };
    this.apply();
  }

  private resize(step: number) {
    if (!this.selected) return;
    const key = this.key(this.selected);
    const size = clamp((this.saved[key]?.size ?? 1) + step, MIN_SIZE, MAX_SIZE);
    this.saved[key] = { ...this.saved[key], size: Math.round(size * 10) / 10 };
    this.save();
    this.apply();
  }

  private save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.saved)); } catch { /* vale só nesta visita */ }
  }
}

/** O quadro dos botões sai da frente quando é arrastado pelo texto. */
function movable(toolbar: HTMLElement) {
  const handle = toolbar.querySelector('p')!;
  let x = 0, y = 0, from: { pointer: number; x: number; y: number } | null = null;
  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    from = { pointer: event.pointerId, x: event.clientX - x, y: event.clientY - y };
  });
  handle.addEventListener('pointermove', (event) => {
    if (event.pointerId !== from?.pointer) return;
    x = event.clientX - from.x;
    y = event.clientY - from.y;
    toolbar.style.translate = `${x}px ${y}px`;
  });
  const drop = () => { from = null; };
  handle.addEventListener('pointerup', drop);
  handle.addEventListener('pointercancel', drop);
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}
