import './InstallGate.css';

// No celular o jogo só roda aberto pelo ícone da tela de início. No navegador,
// esta tela ensina a instalar no lugar do jogo. No computador nada muda.

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}

/** Mostra a tela e devolve `true` quando o jogo não deve começar. */
export function showInstallGate(): boolean {
  const agent = navigator.userAgent;
  const iPhone = /iPhone|iPod/.test(agent);
  if (!iPhone && !/Android/.test(agent)) return false;
  if (!matchMedia('(pointer: coarse)').matches) return false;
  const installed = (navigator as Navigator & { standalone?: boolean }).standalone === true
    || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  if (installed) return false;

  const steps = iPhone
    ? ['Toque em <b>Compartilhar</b> (o quadrado com a seta). Se não aparecer, toque em <b>···</b> primeiro.',
      'Escolha <b>Adicionar à Tela de Início</b> e toque em <b>Adicionar</b>.',
      'Feche o navegador e abra o <b>Racing Lab</b> pelo ícone novo.']
    : ['Toque no menu <b>⋮</b> do Chrome.',
      'Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.',
      'Feche o navegador e abra o <b>Racing Lab</b> pelo ícone novo.'];
  const browser = iPhone ? 'Safari' : 'Chrome';

  // Veio por um convite: o código serve no jogo instalado, que não abre o link.
  const room = new URLSearchParams(location.search).get('sala')?.match(/^\d{6}$/)?.[0];

  const gate = document.createElement('div');
  gate.className = 'install-gate';
  gate.innerHTML = `<section>
    <h2>Instale o Racing Lab</h2>
    <p>No celular o jogo abre só pelo ícone da tela de início, em tela cheia.</p>
    ${room ? `<p class="install-room">Seu amigo chamou você para correr. No jogo, toque em <b>Correr com amigos</b>, depois em <b>Tenho um código</b> e digite <strong>${room.slice(0, 3)} ${room.slice(3)}</strong></p>` : ''}
    <ol>${steps.map((step) => `<li>${step}</li>`).join('')}</ol>
    <button type="button" class="install-now" hidden>INSTALAR</button>
    <button type="button" class="install-copy">COPIAR O ENDEREÇO</button>
    <p class="install-note" aria-live="polite">Abriu de dentro do WhatsApp ou do Instagram? Copie o endereço e cole no ${browser}.</p>
  </section>`;
  const find = <T extends HTMLElement>(selector: string) => gate.querySelector<T>(selector)!;
  const note = find('.install-note');
  const address = `${location.origin}${location.pathname}`;
  find('.install-copy').addEventListener('click', () => {
    void Promise.resolve()
      .then(() => navigator.clipboard.writeText(address))
      .then(() => { note.textContent = `Endereço copiado! Cole no ${browser}.`; })
      .catch(() => { note.textContent = `Digite no ${browser}: ${address.replace(/^https?:\/\//, '')}`; });
  });

  // No Android o Chrome deixa instalar com um toque.
  const install = find<HTMLButtonElement>('.install-now');
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    install.hidden = false;
    install.onclick = () => { install.hidden = true; void (event as InstallPrompt).prompt(); };
  });
  addEventListener('appinstalled', () => { note.textContent = 'Instalado! Agora abra pelo ícone do Racing Lab.'; });

  document.documentElement.classList.add('needs-install');
  document.body.append(gate);
  return true;
}
