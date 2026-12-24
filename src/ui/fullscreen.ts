// Tela cheia no computador, como o app instalado já fica no iPhone.
// O navegador só deixa entrar depois de um clique ou de uma tecla, e Esc sempre sai.

const KEY = 'racing-lab-fullscreen';

/** Botão do menu, ou null no celular e onde não há tela cheia. */
export function setupFullscreen(): HTMLButtonElement | null {
  const root = document.documentElement;
  if (!document.fullscreenEnabled || !matchMedia('(pointer: fine)').matches) return null;

  // Sem escolha guardada: ligada no app instalado, desligada numa aba do navegador.
  let wanted = matchMedia('(display-mode: standalone)').matches;
  try { wanted = (localStorage.getItem(KEY) ?? (wanted ? 'on' : 'off')) === 'on'; } catch { /* armazenamento bloqueado */ }

  const enter = () => { void root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); };

  const button = document.createElement('button');
  button.type = 'button';
  const show = () => {
    const on = document.fullscreenElement !== null;
    button.textContent = on ? 'LIGADA' : 'DESLIGADA';
    button.setAttribute('aria-pressed', String(on));
  };
  button.addEventListener('click', () => {
    wanted = document.fullscreenElement === null;
    try { localStorage.setItem(KEY, wanted ? 'on' : 'off'); } catch { /* sem salvar */ }
    if (wanted) enter();
    else void document.exitFullscreen().catch(() => {});
  });
  document.addEventListener('fullscreenchange', show);
  show();

  // Entra no primeiro clique ou tecla. Uma vez por abertura: quem sair com Esc continua fora.
  const first = (event: Event) => {
    if (event instanceof KeyboardEvent && event.key === 'Escape') return;
    removeEventListener('pointerdown', first, true);
    removeEventListener('keydown', first, true);
    // No próprio botão quem decide é o clique dele.
    if (wanted && !document.fullscreenElement && event.target !== button) enter();
  };
  addEventListener('pointerdown', first, true);
  addEventListener('keydown', first, true);
  return button;
}
