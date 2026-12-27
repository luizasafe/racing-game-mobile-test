import { settingsRow } from '../ui/SettingsMenu';

// "Pausa entre marchas": botão de marcha com defeito ou sujeira repete o aperto e pula uma
// marcha. Depois de uma troca, outro aperto do mesmo botão só vale passada a pausa. A escolha
// é guardada para cada modelo de controle.

const STORAGE_KEY = 'racing-lab-shift-pause';
/** Em segundos; 0 é desligada. */
const OPTIONS = [0, 0.1, 0.3, 0.5, 0.7];
/** Soltar também falha: depois de solto, o botão descansa até este tempo antes de valer de novo. */
const SETTLE_SECONDS = 0.1;

export class ShiftPause {
  /** A linha das configurações; só aparece com um controle conectado. */
  readonly element = document.createElement('div');
  private readonly buttons: HTMLButtonElement[];
  private saved: Record<string, number> = {};
  private pad: string | null = null;
  private seconds = 0;
  private readonly last = new Map<number, { shiftAt: number; downAt: number }>();

  constructor() {
    try {
      this.saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {};
    } catch { /* armazenamento bloqueado ou estragado: tudo desligado */ }
    const choices = document.createElement('div');
    choices.className = 'choice-buttons';
    this.buttons = OPTIONS.map((seconds) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = seconds ? `${String(seconds).replace('.', ',')} s` : 'NÃO';
      button.addEventListener('click', () => this.choose(seconds));
      choices.append(button);
      return button;
    });
    const note = document.createElement('p');
    note.textContent = 'Para botão de marcha que falha e pula uma: outro aperto dele só vale depois desse tempo. Fica guardado para este controle.';
    this.element.append(settingsRow('Pausa entre marchas', choices), note);
    this.element.hidden = true;
  }

  /** O controle que comanda, ou `null` sem nenhum. */
  use(pad: string | null) {
    if (pad === this.pad) return;
    this.pad = pad;
    this.element.hidden = pad === null;
    this.last.clear();
    const seconds = pad === null ? 0 : this.saved[pad];
    this.show(OPTIONS.includes(seconds) ? seconds : 0);
  }

  /** Chame a cada quadro com o botão de marcha; `true` quando o aperto vale. */
  accepts(button: number, tapped: boolean, down: boolean, now = performance.now()) {
    const last = this.last.get(button) ?? { shiftAt: -Infinity, downAt: -Infinity };
    const valid = tapped && (now - last.shiftAt >= this.seconds * 1000)
      && (now - last.downAt >= Math.min(this.seconds, SETTLE_SECONDS) * 1000);
    if (valid) last.shiftAt = now;
    if (down) last.downAt = now;
    this.last.set(button, last);
    return valid;
  }

  private choose(seconds: number) {
    if (this.pad === null) return;
    this.saved[this.pad] = seconds;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.saved)); } catch { /* vale só nesta visita */ }
    this.show(seconds);
  }

  private show(seconds: number) {
    this.seconds = seconds;
    this.buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(OPTIONS[i] === seconds)));
  }
}
