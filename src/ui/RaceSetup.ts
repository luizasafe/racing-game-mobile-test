import './RaceSetup.css';

// A tela "Configurar corrida", entre o menu de abertura e o grid. Cada opção é
// uma linha; outras partes do jogo acrescentam as suas com `addChoice` ou `add`.

export interface Choice<T extends string> {
  /** Guarda a escolha no aparelho com este nome. */
  key: string;
  label: string;
  options: readonly (readonly [T, string])[];
  initial: T;
  /** Chamado quando o jogador muda a escolha. */
  onChange?(value: T): void;
}

export interface Stepper {
  key: string;
  label: string;
  values: readonly number[];
  text(value: number): string;
  initial: number;
  /** Maior valor que vale agora; o escolhido além dele é cortado, sem ser esquecido. */
  limit?(): number;
  onChange?(value: number): void;
}

export class RaceSetup {
  /**
   * Roda entre o botão LARGAR e o grid: uma tomada de tempo, por exemplo, pode
   * acontecer aqui e só depois chamar `go`.
   */
  beforeStart: (go: () => void) => void = (go) => go();
  /** Grid decidido pela classificação: a vaga do jogador (0 é a pole) e a ordem dos outros. */
  qualified: { slot: number; order: string[] } | null = null;
  /** Enquanto definido, REINICIAR chama isto em vez de repetir a largada. */
  restart: (() => void) | null = null;
  /** O jogador voltou ao menu: abandone o que estiver em andamento. */
  quit: () => void = () => {};

  private readonly overlay = document.createElement('div');
  private readonly rows: HTMLElement;

  constructor(private readonly parent: HTMLElement, actions: { start(): void; back(): void }) {
    this.overlay.className = 'race-setup';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `<section class="setup-card" role="dialog" aria-modal="true" aria-label="Configurar corrida">
      <h2>Configurar corrida</h2>
      <div class="setup-rows"></div>
      <div class="setup-actions">
        <button type="button" class="setup-back">VOLTAR</button>
        <button type="button" class="setup-go">LARGAR</button>
      </div>
    </section>`;
    this.rows = this.overlay.querySelector('.setup-rows')!;
    this.overlay.querySelector('.setup-back')!.addEventListener('click', () => actions.back());
    this.overlay.querySelector('.setup-go')!.addEventListener('click', () => actions.start());
    parent.append(this.overlay);
  }

  get isOpen() {
    return !this.overlay.hidden;
  }

  open() {
    this.overlay.hidden = false;
    this.parent.classList.add('is-race-setup');
  }

  close() {
    this.overlay.hidden = true;
    this.parent.classList.remove('is-race-setup');
  }

  /** Esconde (ou mostra) uma linha feita com `addChoice`. */
  hide(key: string, hidden: boolean) {
    this.rows.querySelector<HTMLElement>(`[data-key="${key}"]`)?.classList.toggle('is-off', hidden);
  }

  /** Uma linha pronta, com o próprio controle. */
  add(element: HTMLElement) {
    this.rows.append(element);
  }

  /**
   * Uma linha com duas setas e o valor no meio, para escolhas com muitos valores.
   * A lista pode mudar de tamanho (`limit` diz até onde ir agora).
   */
  addStepper({ key, label, values, text, initial, limit, onChange }: Stepper): { read(): number; refresh(): void } {
    const storageKey = `racing-lab-race-${key}`;
    let value = initial;
    try {
      const stored = Number(localStorage.getItem(storageKey) ?? NaN);
      if (values.includes(stored)) value = stored;
    } catch { /* armazenamento bloqueado */ }

    const output = document.createElement('output');
    const allowed = () => values.filter((v) => v <= (limit?.() ?? Infinity));
    const read = () => Math.min(value, limit?.() ?? Infinity);
    const refresh = () => { output.textContent = text(read()); };
    const arrow = (symbol: string, name: string, step: number) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = symbol;
      button.setAttribute('aria-label', `${label}: ${name}`);
      button.addEventListener('click', () => {
        const list = allowed();
        value = list[(list.indexOf(read()) + step + list.length) % list.length];
        try { localStorage.setItem(storageKey, String(value)); } catch { /* sem salvar */ }
        refresh();
        onChange?.(value);
      });
      return button;
    };
    const group = document.createElement('div');
    group.className = 'difficulty-control';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    group.append(arrow('‹', 'anterior', -1), output, arrow('›', 'próximo', 1));
    refresh();
    const row = document.createElement('div');
    row.className = 'setup-row';
    row.dataset.key = key;
    const name = document.createElement('span');
    name.textContent = label;
    row.append(name, group);
    this.add(row);
    return { read, refresh };
  }

  /** Uma linha de botões, um por opção. Devolve a função que lê a escolha atual. */
  addChoice<T extends string>({ key, label, options, initial, onChange }: Choice<T>): () => T {
    const storageKey = `racing-lab-race-${key}`;
    let value = initial;
    try {
      const stored = localStorage.getItem(storageKey);
      value = options.find(([id]) => id === stored)?.[0] ?? initial;
    } catch { /* armazenamento bloqueado */ }

    const row = document.createElement('div');
    row.className = 'setup-row';
    row.dataset.key = key;
    const name = document.createElement('span');
    name.textContent = label;
    const group = document.createElement('div');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    const buttons = options.map(([id, text]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text;
      button.addEventListener('click', () => {
        value = id;
        try { localStorage.setItem(storageKey, id); } catch { /* sem salvar */ }
        mark();
        onChange?.(id);
      });
      group.append(button);
      return button;
    });
    const mark = () => buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(options[i][0] === value)));
    mark();
    row.append(name, group);
    this.add(row);
    return () => value;
  }
}
