import type * as THREE from 'three';

// A placa de vídeo só prepara cada coisa (programa, textura, malha) no primeiro desenho.
// Desenhar tudo uma vez no carregamento tira esse trabalho do meio da pilotagem.

/**
 * Desenha a cena inteira, até o que está escondido ou fora de vista, em um ponto só da
 * tela. `drawExtras` desenha o que não passa pela câmera principal (os retrovisores).
 */
export function warmUp(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, drawExtras: () => void) {
  const hidden: THREE.Object3D[] = [], culled: THREE.Object3D[] = [];
  const unused: THREE.InstancedBufferGeometry[] = [];
  scene.traverse((object) => {
    if (!object.visible) { hidden.push(object); object.visible = true; }
    if (object.frustumCulled) { culled.push(object); object.frustumCulled = false; }
    // Sem nenhuma cópia (fumaça parada) nada seria desenhado; uma cópia zerada não aparece.
    const geometry = (object as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined;
    if (geometry?.isInstancedBufferGeometry && geometry.instanceCount === 0) { geometry.instanceCount = 1; unused.push(geometry); }
  });
  const layers = camera.layers.mask;
  camera.layers.enableAll();
  renderer.setScissor(0, 0, 1, 1);
  renderer.setScissorTest(true);
  drawExtras();
  renderer.render(scene, camera);
  renderer.setScissorTest(false);
  camera.layers.mask = layers;
  for (const object of hidden) object.visible = false;
  for (const object of culled) object.frustumCulled = true;
  for (const geometry of unused) geometry.instanceCount = 0;
}
