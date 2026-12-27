import './ControlSettings.css';

// Configurações > Controles, separadas por aparelho: controle de videogame, mouse,
// teclado e celular. No celular só aparecem as que servem nele.

const TABS = [['gamepad', 'Controle'], ['mouse', 'Mouse'], ['keyboard', 'Teclado'], ['phone', 'Celular']] as const;
export type ControlDevice = (typeof TABS)[number][0];

export class ControlSettings {
  readonly element = document.createElement('div');
  private readonly buttons = new Map<ControlDevice, HTMLButtonElement>();
  private readonly pages = new Map<ControlDevice, HTMLElement>();
  /** Linhas que valem para mais de um aparelho: vão para a aba aberta. */
  private readonly shared: { devices: readonly ControlDevice[]; element: HTMLElement }[] = [];
  private device: ControlDevice = 'phone';

  constructor(computer: boolean) {
    this.element.className = 'control-settings';
    const tabs = document.createElement('div');
    tabs.className = 'control-tabs';
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Aparelho');
    this.element.append(tabs);
    for (const [device, label] of TABS) {
      if (!computer && (device === 'mouse' || device === 'keyboard')) continue;
      const button = document.createElement('button'), page = document.createElement('div');
      button.type = 'button';
      button.dataset.do = 'tab';
      button.dataset.id = device;
      button.textContent = label;
      button.addEventListener('click', () => this.show(device));
      page.className = 'control-page';
      this.buttons.set(device, button);
      this.pages.set(device, page);
      tabs.append(button);
      this.element.append(page);
    }
    this.show('phone');
  }

  add(device: ControlDevice, ...elements: HTMLElement[]) {
    this.pages.get(device)?.append(...elements);
  }

  /** Uma linha só, que aparece no fim de cada uma destas abas. */
  share(devices: readonly ControlDevice[], element: HTMLElement) {
    this.shared.push({ devices, element });
    this.show(this.device);
  }

  show(device: ControlDevice) {
    const page = this.pages.get(device);
    if (!page) return;
    const changed = device !== this.device;
    this.device = device;
    for (const { devices, element } of this.shared) if (devices.includes(device) && element.parentElement !== page) page.append(element);
    for (const [id, other] of this.pages) other.hidden = id !== device;
    for (const [id, button] of this.buttons) button.setAttribute('aria-pressed', String(id === device));
    const list = this.element.closest('.settings-body');
    if (changed && list) list.scrollTop = 0;
  }

  /** L1/R1 no controle: aba ao lado, dando a volta. `false` com a tela fechada. */
  step(by: -1 | 1) {
    if (!this.element.getClientRects().length) return false;
    const devices = [...this.pages.keys()];
    this.show(devices[(devices.indexOf(this.device) + by + devices.length) % devices.length]!);
    return true;
  }
}
