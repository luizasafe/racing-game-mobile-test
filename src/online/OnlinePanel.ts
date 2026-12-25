import './OnlinePanel.css';
import type { CarColour } from '../ui/CarColour';
import { CAR_COLOURS } from '../vehicles/carColours';
import { CODE_LENGTH, MAX_PLAYERS, readableCode, type Room } from './Room';

// A tela da sala: criar ou entrar com um código, convidar, esperar os amigos e largar.

export interface OnlinePanelActions {
  /** Quem criou a sala escolhe as voltas e larga. */
  configure(): void;
  /** Quem criou a sala começa a tomada de tempo. */
  trial(): void;
  /** A tela abriu ou fechou. */
  toggled(open: boolean): void;
}

interface View {
  title: string;
  text: string;
  main?: { label: string; run(): void };
  second?: { label: string; run(): void };
  leave: string;
}

const inviteText = (code: string) => `Bora correr comigo no Racing Lab? abra o jogo, toque em "Com amigos", depois em "Tenho um código" e digite ${readableCode(code)}. No computador, este link já entra na sala:`;
const ERASE = '⌫';
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', ERASE];

export class OnlinePanel {
  /** Aviso curto durante a corrida. */
  private readonly toast = document.createElement('div');
  private readonly overlay = document.createElement('div');
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;
  private readonly code: HTMLElement;
  private readonly keypad: HTMLElement;
  /** Quem está na sala, o código para chamar mais gente e a cor do carro. */
  private readonly side: HTMLElement;
  /** Entrou com a corrida dos outros em andamento. */
  private late = false;
  private readonly secondButton: HTMLButtonElement;
  private readonly mainButton: HTMLButtonElement;
  private readonly leaveButton: HTMLButtonElement;
  private readonly closeButton: HTMLButtonElement;
  private toastTimer = 0;
  private copied: 'nothing' | 'invite' | 'code' | 'failed' = 'nothing';
  /** Números já digitados; `null` fora da tela de digitar o código. */
  private typed: string | null = null;

  constructor(private readonly parent: HTMLElement, private readonly room: Room, carColour: CarColour, private readonly actions: OnlinePanelActions) {
    this.overlay.className = 'online-panel';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `<section class="start-card" role="dialog" aria-modal="true" aria-label="Correr com amigos">
      <h2></h2>
      <p class="online-text" aria-live="polite"></p>
      <p class="online-code"></p>
      <button type="button" class="start-race"></button>
      <button type="button" class="online-second"></button>
      <button type="button" class="online-close">VOLTAR À PISTA</button>
      <button type="button" class="online-leave"></button>
    </section>
    <aside class="online-side">
      <ul class="online-players"></ul>
      <p class="online-spare"></p>
      <p>Cor do seu carro</p>
    </aside>
    <div class="online-keypad" role="group" aria-label="Números do código">${KEYS.map((key) => (key
      ? `<button type="button" data-key="${key}"${key === ERASE ? ' aria-label="Apagar"' : ''}>${key}</button>` : '<span></span>')).join('')}</div>`;
    const find = <T extends HTMLElement>(selector: string) => this.overlay.querySelector<T>(selector)!;
    this.title = find('h2');
    this.text = find('.online-text');
    this.code = find('.online-code');
    this.keypad = find('.online-keypad');
    this.side = find('.online-side');
    this.side.append(carColour.createPicker());
    this.secondButton = find('.online-second');
    this.mainButton = find('.start-race');
    this.leaveButton = find('.online-leave');
    this.closeButton = find('.online-close');
    this.mainButton.addEventListener('click', () => this.view().main?.run());
    this.secondButton.addEventListener('click', () => this.view().second?.run());
    this.keypad.addEventListener('click', (event) => {
      const key = (event.target as Element).closest<HTMLElement>('[data-key]')?.dataset.key;
      if (key) this.press(key);
    });
    // No computador, o teclado e o colar também valem.
    document.addEventListener('keydown', this.onKey);
    document.addEventListener('paste', this.onPaste);
    this.closeButton.addEventListener('click', () => this.setOpen(false));
    this.leaveButton.addEventListener('click', () => {
      if (this.typed !== null) return this.showTyped(null);
      room.leave();
      this.setOpen(false);
    });
    this.toast.className = 'online-toast';
    this.toast.hidden = true;
    this.toast.setAttribute('role', 'status');
    parent.append(this.overlay, this.toast);
  }

  /** Já houve largada: dá para fechar a tela sem sair da sala. */
  racing = false;

  get open() {
    return !this.overlay.hidden;
  }

  get element(): HTMLElement {
    return this.overlay;
  }

  /** O "B" do controle: volta sem nunca desfazer a sala. */
  back() {
    const { status } = this.room;
    if (this.typed !== null || status === 'off' || status === 'failed') this.leaveButton.click();
    else if (!this.closeButton.hidden) this.closeButton.click();
  }

  setOpen(open: boolean) {
    if (open === this.open) return;
    this.overlay.hidden = !open;
    this.parent.classList.toggle('is-online-panel', open);
    this.copied = 'nothing';
    this.typed = null;
    this.refresh();
    this.actions.toggled(open);
  }

  refresh() {
    const { title, text, main, second, leave } = this.view(), { room } = this;
    this.title.textContent = title;
    this.text.textContent = text;
    const typing = this.typed !== null;
    this.overlay.classList.toggle('is-typing', typing);
    this.keypad.hidden = !typing;
    this.code.hidden = !typing && room.status !== 'waiting';
    this.code.textContent = readableCode(typing ? this.typed!.padEnd(CODE_LENGTH, '–') : room.code);
    this.secondButton.hidden = !second;
    this.secondButton.textContent = second?.label ?? '';
    this.mainButton.hidden = !main;
    this.mainButton.textContent = main?.label ?? '';
    this.leaveButton.textContent = leave;
    this.closeButton.hidden = !this.racing || !room.active;
    this.refreshSide();
  }

  setLate(late: boolean) {
    if (late === this.late) return;
    this.late = late;
    this.refresh();
  }

  private refreshSide() {
    const { room } = this;
    this.side.hidden = !room.connected;
    if (!room.connected) return;
    this.side.querySelector('.online-players')!.replaceChildren(...room.players.map(({ slot, colour }) => {
      const row = document.createElement('li');
      row.style.setProperty('--car', CAR_COLOURS[colour].team.base);
      row.textContent = `${CAR_COLOURS[colour].label}${slot === room.slot ? ' (você)' : ''}${slot ? '' : ' · criou a sala'}`;
      return row;
    }));
    const spare = MAX_PLAYERS - room.players.length, note = this.side.querySelector<HTMLElement>('.online-spare')!;
    note.hidden = !spare;
    note.textContent = `${spare === 1 ? 'Cabe mais 1' : `Cabem mais ${spare}`}. Código: ${readableCode(room.code)}`;
  }

  notify(text: string) {
    this.toast.textContent = text;
    this.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { this.toast.hidden = true; }, 6000);
  }

  private view(): View {
    const { room } = this;
    if (this.typed !== null) {
      return { title: 'Código da sala', text: `Digite os ${CODE_LENGTH} números que seu amigo mandou. A ligação começa sozinha.`, leave: 'VOLTAR' };
    }
    switch (room.status) {
      case 'off':
        return {
          title: 'Correr com amigos',
          text: 'Um cria a sala e manda o código. Os outros digitam o código no jogo deles. Cabem até quatro jogadores.',
          main: { label: 'CRIAR SALA', run: () => room.create() },
          second: { label: 'TENHO UM CÓDIGO', run: () => this.showTyped('') },
          leave: 'VOLTAR',
        };
      case 'waiting':
        return {
          title: 'Sala pronta',
          text: {
            nothing: 'Mande este código para até três amigos e volte para esta tela. Quando alguém entrar, a sala avisa aqui.',
            invite: 'Convite copiado! Cole na conversa com seus amigos e volte para esta tela.',
            code: 'Código copiado! Cole na conversa com seus amigos e volte para esta tela.',
            failed: 'Não consegui copiar sozinho. Mande estes números para seus amigos:',
          }[this.copied],
          main: { label: 'MANDAR CONVITE', run: () => void this.share() },
          second: { label: 'COPIAR SÓ O CÓDIGO', run: () => void this.copy(room.code, 'code') },
          leave: 'FECHAR A SALA',
        };
      case 'joining':
        return {
          title: 'Entrando na sala',
          text: room.friendAway
            ? `Não achei a sala ${readableCode(room.code)} aberta. Confira o código e peça para seu amigo deixar o jogo aberto na tela: a ligação acontece sozinha.`
            : 'Procurando seu amigo. Isso leva alguns segundos.',
          main: room.friendAway ? { label: 'DIGITAR OUTRO CÓDIGO', run: () => this.typeAnother() } : undefined,
          leave: 'DESISTIR',
        };
      case 'connected':
        return {
          title: `${room.players.length} jogadores na sala`,
          text: `${room.role === 'host' ? 'Quando todos estiverem aqui, dê a largada.'
            : this.late ? 'Os outros já estão correndo. Você entra na próxima largada.' : 'Espere: quem criou a sala dá a largada.'} Atraso: ${Math.max(1, Math.round(room.delay))} ms.`,
          main: room.role === 'host' ? { label: 'ESCOLHER VOLTAS E LARGAR', run: () => this.actions.configure() } : undefined,
          second: room.role === 'host' ? { label: 'TOMADA DE TEMPO', run: () => this.actions.trial() } : undefined,
          leave: 'SAIR DA SALA',
        };
      case 'failed':
        return { title: 'Não deu certo', text: room.problem, main: { label: 'TENTAR DE NOVO', run: () => room.retry() }, leave: 'VOLTAR' };
      default:
        return { title: 'Criando a sala', text: 'Só um instante.', leave: 'VOLTAR' };
    }
  }

  private showTyped(typed: string | null) {
    this.typed = typed;
    this.refresh();
  }

  private typeAnother() {
    // Sair da sala fecha a tela.
    this.room.leave();
    this.setOpen(true);
    this.showTyped('');
  }

  private press(key: string) {
    if (this.typed === null) return;
    const typed = key === ERASE ? this.typed.slice(0, -1) : (this.typed + key).slice(0, CODE_LENGTH);
    if (typed.length < CODE_LENGTH) return this.showTyped(typed);
    this.typed = null;
    this.room.join(typed);
  }

  private readonly onKey = (event: KeyboardEvent) => {
    if (this.typed === null || event.ctrlKey || event.metaKey || event.altKey) return;
    if (/^\d$/.test(event.key)) this.press(event.key);
    else if (event.key === 'Backspace') this.press(ERASE);
  };

  private readonly onPaste = (event: ClipboardEvent) => {
    if (this.typed === null) return;
    const code = event.clipboardData?.getData('text').replace(/\s/g, '').match(/\d+/)?.[0];
    if (code?.length !== CODE_LENGTH) return;
    this.typed = '';
    for (const digit of code) this.press(digit);
  };

  dispose() {
    document.removeEventListener('keydown', this.onKey);
    document.removeEventListener('paste', this.onPaste);
  }

  private async copy(text: string, what: 'invite' | 'code') {
    try {
      await navigator.clipboard.writeText(text);
      this.copied = what;
    } catch {
      this.copied = 'failed';
    }
    this.refresh();
  }

  private async share() {
    const url = this.room.inviteUrl, text = inviteText(this.room.code);
    if (navigator.share) {
      try {
        await navigator.share({ text, url });
        return;
      } catch (error) {
        if ((error as Error).name === 'AbortError') return;
      }
    }
    await this.copy(`${text} ${url}`, 'invite');
  }
}
