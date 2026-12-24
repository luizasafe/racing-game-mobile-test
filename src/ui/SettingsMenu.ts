import './SettingsMenu.css';

// Menu da engrenagem: reúne o que não é usado enquanto se pilota.
// Quem usa decide o que pausar (onToggle) e o que colocar em cada seção.

const GEAR_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M10.3 2h3.4l.5 2.6 1.6.7 2.2-1.5 2.4 2.4-1.5 2.2.7 1.6 2.4.5v3.4l-2.4.5-.7 1.6 1.5 2.2-2.4 2.4-2.2-1.5-1.6.7-.5 2.6h-3.4l-.5-2.6-1.6-.7-2.2 1.5-2.4-2.4 1.5-2.2-.7-1.6L2 13.7v-3.4l2.4-.5.7-1.6-1.5-2.2L6 3.6l2.2 1.5 1.6-.7ZM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z"/></svg>`;

export class SettingsMenu {
  private readonly button: HTMLButtonElement;
  private readonly overlay: HTMLDivElement;
  private readonly columns: HTMLDivElement[];
  private readonly onToggle: (open: boolean) => void;

  constructor(parent: HTMLElement, onToggle: (open: boolean) => void) {
    this.onToggle = onToggle;

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'gear-button';
    this.button.innerHTML = GEAR_ICON;
    this.button.setAttribute('aria-label', 'Abrir opções');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.addEventListener('click', () => this.setOpen(true));

    this.overlay = document.createElement('div');
    this.overlay.className = 'settings-overlay';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `
      <section class="settings-panel" role="dialog" aria-modal="true" aria-label="Opções">
        <header class="settings-header">
          <div><strong>OPÇÕES</strong><span>Jogo pausado</span></div>
          <button type="button" class="settings-close">VOLTAR À PISTA</button>
        </header>
        <div class="settings-body"><div class="settings-column"></div><div class="settings-column"></div></div>
      </section>`;
    this.columns = [...this.overlay.querySelectorAll<HTMLDivElement>('.settings-column')];
    this.overlay.querySelector('.settings-close')!.addEventListener('click', () => this.setOpen(false));
    // Tocar fora do painel também fecha.
    this.overlay.addEventListener('click', (event) => {
      if (event.target === this.overlay) this.setOpen(false);
    });

    parent.append(this.button, this.overlay);
  }

  /** O que acontece com a corrida enquanto o menu está aberto. */
  setNote(text: string) {
    this.overlay.querySelector('.settings-header span')!.textContent = text;
  }

  add(column: 0 | 1, ...elements: HTMLElement[]) {
    this.columns[column].append(...elements);
  }

  toggle() {
    this.setOpen(this.overlay.hidden);
  }

  private setOpen(open: boolean) {
    this.overlay.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    this.onToggle(open);
  }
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
  storageKey: string, onChange: (on: boolean) => void, { initial = false, labels = ['LIGADA', 'DESLIGADA'] } = {},
) {
  const button = document.createElement('button');
  button.type = 'button';
  let on = initial;
  try { on = (localStorage.getItem(storageKey) ?? (initial ? 'on' : 'off')) === 'on'; } catch { /* armazenamento bloqueado */ }
  const apply = () => {
    button.textContent = on ? labels[0] : labels[1];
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
