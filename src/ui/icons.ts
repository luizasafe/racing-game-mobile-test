// Ícones de traço, originais, usados nos menus.

const PATHS = {
  gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.500"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M18.400 5.600l-1.800 1.800M7.400 16.600l-1.800 1.800"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M5 5l14 14M19 5L5 19"/>',
  pause: '<path d="M8.500 5v14M15.500 5v14"/>',
  video: '<rect x="3" y="7" width="12" height="10" rx="2"/><path d="M15 11l6-3v8l-6-3"/>',
  garage: '<path d="M3 10l9-7 9 7"/><path d="M5 10v9h14v-9"/><path d="M9 19v-6h6v6"/>',
} as const;

export type IconName = keyof typeof PATHS;

export const icon = (name: IconName) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;
