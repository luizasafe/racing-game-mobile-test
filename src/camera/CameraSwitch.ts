import type * as THREE from 'three';
import { icon } from '../ui/icons';
import { switchWords } from '../ui/switchWords';
import './CameraSwitch.css';

const STORAGE_KEY = 'racing-lab-camera';
/** De dentro, painel e volante ficam a meio metro: o plano de corte chega mais perto. */
const NEAR = { chase: 0.3, cockpit: 0.2 };

const ICON = icon('video');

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

  toggle() {
    this.apply(!this.inside);
    try { localStorage.setItem(STORAGE_KEY, this.inside ? 'inside' : 'outside'); } catch { /* sem salvar */ }
  }

  private apply(inside: boolean) {
    this.inside = inside;
    switchWords(this.menuButton, ['ATRÁS DO CARRO', 'DENTRO'], !inside);
    this.camera.near = inside ? NEAR.cockpit : NEAR.chase;
    this.camera.updateProjectionMatrix();
  }
}
