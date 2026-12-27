import './MenuNavigator.css';

// O controle de videogame nos menus: analógico ou direcional anda entre os
// botões da tela aberta, A/✕ aperta o que está marcado e B/○ volta.

export type Direction = 'up' | 'down' | 'left' | 'right';

/** Uma tela aberta: onde procurar os botões, o que vem marcado e o que o B faz. */
export interface MenuScreen {
  root: HTMLElement;
  /** Seletor do botão principal, marcado quando a tela abre. */
  primary?: string;
  back?(): void;
}

const FOCUS = 'pad-focus';
/** Desvio de lado custa mais que distância: a marca anda em linha reta. */
const SIDEWAYS = 3;

export class MenuNavigator {
  private current: HTMLElement | null = null;
  private screen: HTMLElement | null = null;
  /** Para reencontrar o botão quando a tela é redesenhada. */
  private last = { key: '', index: 0 };
  /** O contorno, fora das telas para não ser cortado por elas. */
  private readonly ring = document.createElement('div');

  constructor() {
    this.ring.className = 'pad-ring';
    this.ring.hidden = true;
    document.body.append(this.ring);
    // Dedo ou mouse: a marca do controle sai da tela.
    document.addEventListener('pointerdown', () => this.clear(), { capture: true });
  }

  /** Chame a cada quadro com o controle no comando; `null` durante a pilotagem. */
  sync(screen: MenuScreen | null) {
    if (!screen) {
      this.clear();
      this.screen = null;
      return;
    }
    const changed = screen.root !== this.screen;
    this.screen = screen.root;
    if (!changed && this.current && screen.root.contains(this.current) && usable(this.current)) return this.follow();
    const items = focusable(screen.root);
    const again = changed ? undefined : items.find((item) => signature(item) === this.last.key);
    const primary = screen.primary ? items.find((item) => item.matches(screen.primary!)) : undefined;
    this.mark(again ?? primary ?? items[changed ? 0 : Math.max(0, Math.min(this.last.index, items.length - 1))] ?? null, items);
  }

  /** A tela mudou por inteiro (outra aba): volta a marcar o botão principal. */
  reset() {
    this.clear();
    this.screen = null;
  }

  /** Anda para o botão vizinho; `true` quando a marca saiu de um botão. */
  move(screen: MenuScreen, direction: Direction): boolean {
    this.sync(screen);
    const from = this.current;
    if (!from) return false;
    // A barra deslizante anda com os lados.
    if (from instanceof HTMLInputElement && from.type === 'range' && (direction === 'left' || direction === 'right')) {
      if (direction === 'left') from.stepDown(); else from.stepUp();
      from.dispatchEvent(new Event('input', { bubbles: true }));
      from.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    const items = focusable(screen.root);
    const a = from.getBoundingClientRect();
    const vertical = direction === 'up' || direction === 'down';
    const sign = direction === 'down' || direction === 'right' ? 1 : -1;
    let best: HTMLElement | null = null, bestScore = Infinity;
    for (const item of items) {
      if (item === from) continue;
      const b = item.getBoundingClientRect();
      const along = sign * (vertical ? b.top + b.height / 2 - a.top - a.height / 2 : b.left + b.width / 2 - a.left - a.width / 2);
      if (along <= 4) continue;
      // Folga entre as faixas dos dois: zero quando um está na frente do outro.
      const aside = Math.max(0, vertical ? Math.max(b.left - a.right, a.left - b.right) : Math.max(b.top - a.bottom, a.top - b.bottom));
      const off = Math.abs(vertical ? b.left + b.width / 2 - a.left - a.width / 2 : b.top + b.height / 2 - a.top - a.height / 2);
      // Para os lados, só quem está na mesma linha.
      if (!vertical && aside > 0) continue;
      const score = along + aside * SIDEWAYS + off * 0.2;
      if (score < bestScore) { best = item; bestScore = score; }
    }
    if (!best) return false;
    this.mark(best, items);
    return true;
  }

  press(screen: MenuScreen) {
    this.sync(screen);
    this.current?.click();
  }

  /** Analógico direito: rola listas e textos que passam da tela. */
  scroll(screen: MenuScreen, pixels: number) {
    for (const element of [screen.root, ...screen.root.querySelectorAll<HTMLElement>('*')]) {
      if (element.scrollHeight <= element.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(element).overflowY)) continue;
      element.scrollTop += pixels;
      return;
    }
  }

  private mark(element: HTMLElement | null, items: HTMLElement[]) {
    this.clear();
    this.current = element;
    if (!element) return;
    element.classList.add(FOCUS);
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.last = { key: signature(element), index: items.indexOf(element) };
    this.follow();
  }

  /** Põe o contorno em volta do botão marcado, que pode ter rolado ou mudado de lugar. */
  private follow() {
    const element = this.current!;
    const rect = element.getBoundingClientRect();
    // Rolado para fora da lista: o contorno some junto.
    let outside = false;
    for (let parent = element.parentElement; parent && !outside; parent = parent.parentElement) {
      if (getComputedStyle(parent).overflowY === 'visible') continue;
      const view = parent.getBoundingClientRect(), middle = rect.top + rect.height / 2;
      outside = middle < view.top || middle > view.bottom;
    }
    this.ring.hidden = outside;
    Object.assign(this.ring.style, {
      left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
      borderRadius: getComputedStyle(element).borderRadius,
    });
  }

  private clear() {
    this.current?.classList.remove(FOCUS);
    this.current = null;
    this.ring.hidden = true;
  }
}

function focusable(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>('button, input, summary')].filter(usable);
}

/** Ligado e na tela. */
function usable(item: HTMLElement) {
  return !(item as HTMLButtonElement).disabled && item.getClientRects().length > 0 && getComputedStyle(item).visibility !== 'hidden';
}

function signature(element: HTMLElement) {
  return [element.dataset.do, element.dataset.id, element.dataset.key, element.getAttribute('aria-label'), element.className.replace(FOCUS, '').trim()].join('|');
}
