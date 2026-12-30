import { isTrackId, type TrackId } from './trackConfigs';

// Qual pista carregar. A cena é montada uma vez só, na abertura: trocar de pista guarda
// a escolha, recarrega o jogo e volta para a tela em que o jogador estava.

/** A mesma chave que a linha "Pista" de `RaceSetup` usa para guardar a escolha. */
const CHOICE_KEY = 'racing-lab-race-track';
const RESUME_KEY = 'racing-lab-resume';

const SCREENS = ['setup', 'career', 'events', 'friends'] as const;
export type ResumeScreen = typeof SCREENS[number];

let current: TrackId = 'interlagos';

/** Pista para esta visita. O convite de um amigo é sempre em Interlagos. */
export function chosenTrack(): TrackId {
  try {
    if (new URLSearchParams(location.search).has('sala')) localStorage.setItem(CHOICE_KEY, 'interlagos');
    const saved = localStorage.getItem(CHOICE_KEY);
    if (isTrackId(saved)) current = saved;
  } catch { /* sem armazenamento: só Interlagos */ }
  return current;
}

/** Recarrega em outra pista e abre `screen`. Devolve `false` se ela já é a pista carregada. */
export function switchTrack(id: TrackId, screen: ResumeScreen) {
  if (id === current) return false;
  try {
    localStorage.setItem(CHOICE_KEY, id);
    sessionStorage.setItem(RESUME_KEY, screen);
  } catch { /* sem armazenamento não há como trocar */ }
  location.reload();
  return true;
}

/** Tela que estava aberta antes da troca; só vale uma vez. */
export function takeResume(): ResumeScreen | null {
  try {
    const saved = sessionStorage.getItem(RESUME_KEY);
    sessionStorage.removeItem(RESUME_KEY);
    return SCREENS.find((screen) => screen === saved) ?? null;
  } catch {
    return null;
  }
}
