// Ícones de traço, originais, usados nos menus.

const PATHS = {
  flag: '<path d="M5 21V4M5 4c4-2.5 8 2.500 14 0v10c-6 2.500-10-2.500-14 0"/>',
  cup: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5c0 3 1.500 4 3.500 4M16 6h3c0 3-1.500 4-3.500 4M12 13v4M8.500 20h7M10 17h4v3h-4z"/>',
  clock: '<circle cx="12" cy="13.500" r="7.500"/><path d="M12 13.500v-4M10 3h4M12 3v3M18 7l1.500-1.500"/>',
  people: '<circle cx="9" cy="8" r="3.200"/><path d="M3.500 19c0-7 11-7 11 0M16 5.500a3 3 0 0 1 0 5.500M17.500 14.500c2 .7 3 2.300 3 4.500"/>',
  gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.500"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M18.400 5.600l-1.800 1.800M7.400 16.600l-1.800 1.800"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
  home: '<path d="M4 11l8-7 8 7M6.500 9.500V20h11V9.500"/>',
  sound: '<path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11"/>',
  wheel: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2.500"/><path d="M3.700 11h5.900M14.400 11h5.900M12 14.500v6"/>',
  helmet: '<path d="M4 17v-4a8 8 0 0 1 16 0v4H4zM20 12h-8a2 2 0 0 0 0 4h8"/>',
  screen: '<rect x="3" y="5" width="18" height="12" rx="1.500"/><path d="M9 21h6M12 17v4"/>',
  camera: '<path d="M4 8h3l1.500-2.500h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>',
  car: '<path d="M3 16v-4l2.500-1L8 7h8l2.500 4 2.500 1v4zM6 16v2.500M18 16v2.500M6 11h12"/>',
} as const;

export type IconName = keyof typeof PATHS;

export const icon = (name: IconName) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;
