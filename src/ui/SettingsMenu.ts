import './SettingsMenu.css';
import { creditsList } from './Credits';
import { icon } from './icons';
import { switchWords } from './switchWords';

// Menu de pausa. A primeira tela é a pausa (retomar e sair); as opções ficam em
// "Configurações", separadas por assunto. Quem usa decide o que pausar (onToggle)
// e o que colocar em cada categoria.

/** As categorias, na ordem em que aparecem. */
const CATEGORIES = [
  ['sound', 'Som'],
  ['controls', 'Controles'],
  ['driving', 'Pilotagem'],
  ['graphics', 'Gráficos'],
  ['view', 'Tela e câmera'],
  ['car', 'Carro'],
] as const;
export type SettingsCategory = typeof CATEGORIES[number][0];
type Page = 'pause' | 'settings' | 'bindings' | 'credits' | SettingsCategory;

/** Um número do quadro da corrida na pausa. */
export interface PauseStat {
  label: string;
  value: string;
  accent?: boolean;
}

export class SettingsMenu {
  private readonly button: HTMLButtonElement;
  private readonly overlay: HTMLDivElement;
  private readonly onToggle: (open: boolean) => void;
  private readonly pages = new Map<Page, HTMLElement>();
  private readonly backButton: HTMLButtonElement;
  private readonly closeButton: HTMLButtonElement;
  private page: Page = 'pause';
  /** De que categoria a tela de botões foi aberta, para o "voltar". */
  private parent: Page = 'settings';
  private last: SettingsCategory = 'sound';
  private readonly summaryBox = document.createElement('div');
  /** Como está a corrida; lido cada vez que o menu abre. */
  summary: () => PauseStat[] = () => [];
  /** Aberto fora de uma corrida: vai direto para as configurações. */
  private settingsOnly = false;

  constructor(parent: HTMLElement, onToggle: (open: boolean) => void, private readonly outsideRace: () => boolean) {
    this.onToggle = onToggle;

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'gear-button';
    this.button.innerHTML = icon('pause');
    this.button.setAttribute('aria-label', 'Pausar e abrir o menu');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.addEventListener('click', () => this.setOpen(true));

    this.overlay = document.createElement('div');
    this.overlay.className = 'settings-overlay';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `
      <section class="settings-panel" role="dialog" aria-modal="true" aria-label="Pausa e configurações">
        <header class="settings-header">
          <button type="button" class="settings-back" aria-label="Voltar">${icon('back')}</button>
          <div><strong></strong><span></span></div>
          <button type="button" class="settings-close">${icon('close')}</button>
        </header>
        <div class="settings-body"></div>
      </section>`;
    this.backButton = this.overlay.querySelector('.settings-back')!;
    this.closeButton = this.overlay.querySelector('.settings-close')!;
    this.backButton.addEventListener('click', () => this.show(
      this.page === 'bindings' ? this.parent : this.page === 'settings' ? 'pause' : 'settings'));
    this.closeButton.addEventListener('click', () => this.setOpen(false));
    // Tocar fora do painel também fecha.
    this.overlay.addEventListener('click', (event) => {
      if (event.target === this.overlay) this.setOpen(false);
    });

    const body = this.overlay.querySelector('.settings-body')!;
    for (const id of ['pause', 'settings', 'bindings', 'credits', ...CATEGORIES.map(([category]) => category)] as const) {
      const page = document.createElement('div');
      page.className = 'settings-page';
      page.dataset.page = id;
      this.pages.set(id, page);
      body.append(page);
    }
    this.pages.get('pause')!.append(
      menuButton('RETOMAR', 'menu-primary', () => this.setOpen(false)),
      menuButton('CONFIGURAÇÕES', '', () => this.show('settings')),
    );
    for (const [id, label] of CATEGORIES) {
      const button = menuButton(label, 'settings-category', () => this.show(id));
      button.dataset.category = id;
      this.pages.get('settings')!.append(button);
    }

    const credits = document.createElement('button');
    credits.type = 'button';
    credits.className = 'settings-credits';
    credits.textContent = 'Créditos';
    credits.addEventListener('click', () => this.show('credits'));
    this.pages.get('settings')!.append(credits);
    this.pages.get('credits')!.append(creditsList());

    this.summaryBox.className = 'pause-summary';
    this.overlay.append(this.summaryBox);
    parent.append(this.button, this.overlay);
  }

  /** O que acontece com a corrida enquanto o menu está aberto. */
  setNote(text: string) {
    this.overlay.querySelector('.settings-header span')!.textContent = text;
  }

  add(category: SettingsCategory, ...elements: HTMLElement[]) {
    this.pages.get(category)!.append(...elements);
  }

  /** A tela de "Botões e teclas", aberta por dentro de uma categoria. */
  setBindings(element: HTMLElement) {
    this.pages.get('bindings')!.append(element);
  }

  openBindings() {
    this.parent = this.page;
    this.show('bindings');
  }

  /** Um botão a mais na tela de pausa, abaixo de "Configurações". */
  addAction(label: string, run: () => void) {
    const button = menuButton(label, '', run);
    this.pages.get('pause')!.append(button);
    return button;
  }

  /** O "B" do controle: uma tela para trás e, na primeira, fecha. */
  back() {
    if (!this.backButton.hidden) this.backButton.click();
    else this.setOpen(false);
  }

  /** A caixa do menu, para o controle procurar os botões. */
  get element(): HTMLElement {
    return this.overlay;
  }

  /** Abre na primeira tela; aberto, fecha de qualquer uma (o Start do controle). */
  toggle() {
    this.setOpen(this.overlay.hidden);
  }

  private setOpen(open: boolean) {
    if (open) {
      this.settingsOnly = this.outsideRace();
      // Categoria sem nenhuma opção neste aparelho não aparece.
      for (const button of this.overlay.querySelectorAll<HTMLButtonElement>('.settings-category')) {
        button.hidden = !this.pages.get(button.dataset.category as SettingsCategory)!.childElementCount;
      }
      this.fillSummary();
      this.show(this.settingsOnly ? 'settings' : 'pause');
    }
    this.overlay.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    this.onToggle(open);
  }

  private fillSummary() {
    this.summaryBox.replaceChildren(...this.summary().map(({ label, value, accent }) => {
      const box = document.createElement('div'), name = document.createElement('span'), number = document.createElement('strong');
      box.classList.toggle('is-accent', !!accent);
      name.textContent = label;
      number.textContent = value;
      box.append(name, number);
      return box;
    }));
  }

  private show(page: Page) {
    this.page = page;
    for (const [id, element] of this.pages) element.hidden = id !== page;
    this.overlay.classList.toggle('is-pause', page === 'pause');
    this.summaryBox.hidden = page !== 'pause' || !this.summaryBox.childElementCount;
    this.overlay.querySelector('.settings-header strong')!.textContent = page === 'pause'
      ? 'PAUSA'
      : page === 'settings' ? 'CONFIGURAÇÕES' : page === 'bindings' ? 'BOTÕES E TECLAS' : page === 'credits' ? 'CRÉDITOS' : CATEGORIES.find(([id]) => id === page)![1].toUpperCase();
    this.overlay.querySelector('.settings-panel')!.setAttribute('data-page', page);
    // No menu de abertura não há corrida pausada.
    this.overlay.querySelector<HTMLElement>('.settings-header span')!.hidden = this.settingsOnly;
    this.backButton.hidden = page === 'pause' || (page === 'settings' && this.settingsOnly);
    // Na tela de pausa o "Retomar" grande já faz isso.
    this.closeButton.hidden = page === 'pause';
    this.closeButton.setAttribute('aria-label', this.settingsOnly ? 'Fechar' : 'Retomar');
    // De volta à lista, a categoria em que o jogador estava fica acesa.
    if (page !== 'pause' && page !== 'settings' && page !== 'bindings' && page !== 'credits') this.last = page;
    for (const button of this.overlay.querySelectorAll<HTMLElement>('.settings-category')) button.toggleAttribute('data-last', button.dataset.category === this.last);
    this.overlay.querySelector('.settings-body')!.scrollTop = 0;
  }
}

function menuButton(label: string, className: string, run: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `menu-button ${className}`.trim();
  button.textContent = label;
  button.addEventListener('click', run);
  return button;
}

export function settingsRow(label: string, control: HTMLElement) {
  const row = document.createElement('div');
  row.className = 'settings-row';
  const text = document.createElement('span');
  text.textContent = label;
  row.append(text, control);
  return row;
}

/** Chave liga/desliga que guarda a escolha no aparelho. */
export function savedSwitch(
  storageKey: string, onChange: (on: boolean) => void, { initial = false, labels = ['LIGADA', 'DESLIGADA'] }: { initial?: boolean; labels?: [string, string] } = {},
) {
  const button = document.createElement('button');
  button.type = 'button';
  let on = initial;
  try { on = (localStorage.getItem(storageKey) ?? (initial ? 'on' : 'off')) === 'on'; } catch { /* armazenamento bloqueado */ }
  const apply = () => {
    switchWords(button, labels, on);
    button.setAttribute('aria-pressed', String(on));
    onChange(on);
  };
  button.addEventListener('click', () => {
    on = !on;
    try { localStorage.setItem(storageKey, on ? 'on' : 'off'); } catch { /* sem salvar */ }
    apply();
  });
  apply();
  return button;
}
