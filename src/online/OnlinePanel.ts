import './OnlinePanel.css';
import type { Room } from './Room';

// A tela da sala: criar, mandar o link, esperar o amigo e largar.

export interface OnlinePanelActions {
  /** Quem criou a sala escolhe as voltas e larga. */
  configure(): void;
  /** A tela abriu ou fechou. */
  toggled(open: boolean): void;
}

interface View {
  title: string;
  text: string;
  main?: { label: string; run(): void };
  leave: string;
}

const INVITE_TEXT = 'Bora correr comigo no Racing Lab? Abra o link e deixe o celular deitado:';

export class OnlinePanel {
  /** Aviso curto durante a corrida. */
  private readonly toast = document.createElement('div');
  private readonly overlay = document.createElement('div');
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;
  private readonly link: HTMLElement;
  private readonly mainButton: HTMLButtonElement;
  private readonly leaveButton: HTMLButtonElement;
  private readonly closeButton: HTMLButtonElement;
  private toastTimer = 0;
  private copied = false;

  constructor(private readonly parent: HTMLElement, private readonly room: Room, private readonly actions: OnlinePanelActions) {
    this.overlay.className = 'online-panel';
    this.overlay.hidden = true;
    this.overlay.innerHTML = `<section class="start-card" role="dialog" aria-modal="true" aria-label="Correr com amigo">
      <h2></h2>
      <p class="online-text" aria-live="polite"></p>
      <p class="online-link"></p>
      <button type="button" class="start-race"></button>
      <button type="button" class="online-close">VOLTAR À PISTA</button>
      <button type="button" class="online-leave"></button>
    </section>`;
    const find = <T extends HTMLElement>(selector: string) => this.overlay.querySelector<T>(selector)!;
    this.title = find('h2');
    this.text = find('.online-text');
    this.link = find('.online-link');
    this.mainButton = find('.start-race');
    this.leaveButton = find('.online-leave');
    this.closeButton = find('.online-close');
    this.mainButton.addEventListener('click', () => this.view().main?.run());
    this.closeButton.addEventListener('click', () => this.setOpen(false));
    this.leaveButton.addEventListener('click', () => {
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

  setOpen(open: boolean) {
    if (open === this.open) return;
    this.overlay.hidden = !open;
    this.parent.classList.toggle('is-online-panel', open);
    this.copied = false;
    this.refresh();
    this.actions.toggled(open);
  }

  refresh() {
    const { title, text, main, leave } = this.view(), { room } = this;
    this.title.textContent = title;
    this.text.textContent = text;
    this.link.hidden = room.status !== 'waiting';
    this.link.textContent = room.inviteUrl.replace(/^https?:\/\//, '');
    this.mainButton.hidden = !main;
    this.mainButton.textContent = main?.label ?? '';
    this.leaveButton.textContent = leave;
    this.closeButton.hidden = !this.racing || !room.active;
  }

  notify(text: string) {
    this.toast.textContent = text;
    this.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { this.toast.hidden = true; }, 6000);
  }

  private view(): View {
    const { room } = this;
    switch (room.status) {
      case 'waiting':
        return {
          title: 'Sala pronta',
          text: this.copied
            ? 'Link copiado! Cole na conversa com seu amigo e volte para esta tela.'
            : 'Mande o link para seu amigo e volte para esta tela. Quando ele abrir, a sala avisa aqui.',
          main: { label: 'MANDAR O LINK', run: () => void this.share() },
          leave: 'FECHAR A SALA',
        };
      case 'joining':
        return {
          title: 'Entrando na sala',
          text: room.friendAway
            ? 'Seu amigo não está com o jogo aberto na tela. Peça para ele voltar ao jogo: a ligação acontece sozinha.'
            : 'Procurando seu amigo. Isso leva alguns segundos.',
          leave: 'DESISTIR',
        };
      case 'connected':
        return {
          title: 'Vocês estão ligados',
          text: `Você é o carro laranja e seu amigo é o azul. Atraso entre vocês: ${Math.max(1, Math.round(room.delay))} ms.${
            room.role === 'host' ? '' : ' Espere: quem criou a sala dá a largada.'}`,
          main: room.role === 'host' ? { label: 'ESCOLHER VOLTAS E LARGAR', run: () => this.actions.configure() } : undefined,
          leave: 'SAIR DA SALA',
        };
      case 'failed':
        return { title: 'Não deu certo', text: room.problem, main: { label: 'TENTAR DE NOVO', run: () => room.retry() }, leave: 'VOLTAR' };
      default:
        return { title: 'Criando a sala', text: 'Só um instante.', leave: 'VOLTAR' };
    }
  }

  private async share() {
    const url = this.room.inviteUrl;
    if (navigator.share) {
      try {
        await navigator.share({ text: INVITE_TEXT, url });
        return;
      } catch (error) {
        if ((error as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      this.copied = true;
      this.refresh();
    } catch {
      this.text.textContent = 'Não consegui copiar sozinho. Digite este endereço na conversa:';
    }
  }
}
