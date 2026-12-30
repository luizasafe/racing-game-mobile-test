import './RestartConfirm.css';

// "Tem certeza?" antes de reiniciar a corrida: NÃO vem marcado, SIM refaz a corrida.

export class RestartConfirm {
  readonly element = document.createElement('div');
  private onYes: (() => void) | null = null;

  constructor(parent: HTMLElement, private readonly changed: () => void) {
    this.element.className = 'restart-confirm';
    this.element.hidden = true;
    this.element.innerHTML = `<section class="restart-card" role="alertdialog" aria-label="Reiniciar a corrida">
      <h2>Tem certeza?</h2>
      <p></p>
      <div class="restart-actions">
        <button type="button" class="restart-no" data-no>NÃO</button>
        <button type="button" class="restart-yes" data-yes>SIM</button>
      </div>
    </section>`;
    this.element.querySelector('[data-no]')!.addEventListener('click', () => this.cancel());
    this.element.querySelector('[data-yes]')!.addEventListener('click', () => this.yes());
    parent.append(this.element);
  }

  get isOpen() {
    return !this.element.hidden;
  }

  /** Abre a pergunta; `go` roda só se a pessoa disser SIM. */
  ask(go: () => void, note = 'A corrida volta para o começo.') {
    if (this.isOpen) return;
    this.element.querySelector('p')!.textContent = note;
    this.onYes = go;
    this.element.hidden = false;
    this.element.querySelector<HTMLElement>('[data-no]')!.focus({ preventScroll: true });
    this.changed();
  }

  cancel() {
    this.close();
  }

  private yes() {
    const go = this.onYes;
    this.close();
    go?.();
  }

  private close() {
    if (!this.isOpen) return;
    this.element.hidden = true;
    this.onYes = null;
    this.changed();
  }
}
