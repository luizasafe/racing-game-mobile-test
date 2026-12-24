import { savedSwitch } from './SettingsMenu';

/** Seletor de pista seca ou chuva. A escolha fica no aparelho e vale na próxima largada. */
export class WeatherChoice {
  readonly element: HTMLButtonElement;
  wet = false;

  constructor(onChange: () => void) {
    this.element = savedSwitch('racing-lab-rain', (on) => { this.wet = on; onChange(); }, { labels: ['CHUVA', 'SECO'] });
  }
}
