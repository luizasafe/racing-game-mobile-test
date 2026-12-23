import type * as THREE from 'three';
import './CameraSwitch.css';

const STORAGE_KEY = 'racing-lab-camera';
/** De dentro, painel e volante ficam a meio metro: o plano de corte chega mais perto. */
const NEAR = { chase: 0.3, cockpit: 0.2 };

const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M4 6h10a2 2 0 0 1 2 2v2l4.4-2.6a.7.7 0 0 1 1.1.6v8a.7.7 0 0 1-1.1.6L16 14v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/></svg>`;

/** Escolha da câmera: um botão na pista e outro no menu, com a escolha guardada. */
export class CameraSwitch {
  readonly menuButton = document.createElement('button');
  inside = false;
  private readonly button = document.createElement('button');

  constructor(parent: HTMLElement, private readonly camera: THREE.PerspectiveCamera) {
    this.button.type = this.menuButton.type = 'button';
    this.button.className = 'camera-button';
    this.button.innerHTML = ICON;
    this.button.setAttribute('aria-label', 'Trocar câmera');
    // No toque, responde ao encostar: com outro dedo na direção o Safari não gera o clique.
    this.button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      this.toggle();
    });
    this.button.addEventListener('click', (event) => { if (event.detail === 0) this.toggle(); });
    this.menuButton.addEventListener('click', () => this.toggle());
    parent.append(this.button);
    let stored: string | null = null;
    try { stored = localStorage.getItem(STORAGE_KEY); } catch { /* armazenamento bloqueado */ }
    this.apply(stored === 'inside');
  }

  private toggle() {
    this.apply(!this.inside);
    try { localStorage.setItem(STORAGE_KEY, this.inside ? 'inside' : 'outside'); } catch { /* sem salvar */ }
  }

  private apply(inside: boolean) {
    this.inside = inside;
    this.menuButton.textContent = inside ? 'DENTRO DO CARRO' : 'ATRÁS DO CARRO';
    this.camera.near = inside ? NEAR.cockpit : NEAR.chase;
    this.camera.updateProjectionMatrix();
  }
}
