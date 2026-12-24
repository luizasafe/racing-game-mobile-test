// O que aparece na pista sobre desempenho: nada, só o FPS ou o painel completo.

type FpsMode = 'off' | 'fps' | 'full';

const MODES: ReadonlyArray<[FpsMode, string]> = [['off', 'NÃO'], ['fps', 'SÓ FPS'], ['full', 'COMPLETO']];
const STORAGE_KEY = 'racing-lab-fps-mode';

export class FpsDisplay {
  /** Os três botões para o menu de opções. */
  readonly options = document.createElement('div');
  /** O número sozinho, mostrado sobre a pista. */
  readonly badge = document.createElement('div');

  constructor(private readonly panel: HTMLElement) {
    this.options.className = 'choice-buttons';
    this.options.setAttribute('role', 'group');
    this.options.setAttribute('aria-label', 'FPS na pista');
    this.badge.className = 'fps-badge';
    this.badge.innerHTML = '<strong>—</strong> FPS';
    for (const [mode, label] of MODES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.fpsMode = mode;
      button.textContent = label;
      button.addEventListener('click', () => this.setMode(mode, true));
      this.options.append(button);
    }
    let saved: string | null = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch { /* sem armazenamento: começa desligado */ }
    this.setMode(MODES.find(([mode]) => mode === saved)?.[0] ?? 'off', false);
  }

  setFps(value: string) {
    this.badge.querySelector('strong')!.textContent = value;
  }

  private setMode(mode: FpsMode, save: boolean) {
    this.badge.hidden = mode !== 'fps';
    this.panel.hidden = mode !== 'full';
    this.options.querySelectorAll('button').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.fpsMode === mode));
    });
    if (!save) return;
    try { localStorage.setItem(STORAGE_KEY, mode); } catch { /* a escolha vale só nesta sessão */ }
  }
}
