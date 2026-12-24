import type * as THREE from 'three';
import type { CockpitReadout } from './cockpitDisplay';
import type { Team } from './gt3Livery';

export interface CarVisualInput {
  speedKmh: number;
  /** De -1 (esquerda) a 1 (direita). */
  steering: number;
  braking: boolean;
  /** Só com a câmera dentro do carro: o que o painel mostra. */
  cockpit?: CockpitReadout;
  /** Quanto cada roda subiu: dianteiras e depois traseiras, esquerda primeiro. */
  wheelTravel?: readonly number[];
}

/** O que o jogo precisa do modelo de qualquer carro. */
export interface CarVisual {
  readonly object: THREE.Object3D;
  /** Olhos do piloto, para a câmera interna. */
  readonly eye: { x: number; y: number; z: number };
  update(deltaSeconds: number, input: CarVisualInput): void;
  repaint(team: Team): void;
  renderMirrors(renderer: THREE.WebGLRenderer, scene: THREE.Scene, width: number, economy: boolean): void;
  dispose(): void;
}
