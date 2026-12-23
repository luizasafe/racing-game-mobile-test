
import * as THREE from 'three';
import './style.css';

const mount = document.querySelector<HTMLDivElement>('#scene');
const status = document.querySelector<HTMLSpanElement>('#status');

if (!mount || !status) {
  throw new Error('Elementos principais da página não foram encontrados.');
}

const sceneElement: HTMLDivElement = mount;
const statusElement: HTMLSpanElement = status;

try {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#080d16');

  const camera = new THREE.PerspectiveCamera(
    55,
    sceneElement.clientWidth / Math.max(sceneElement.clientHeight, 1),
    0.1,
    100,
  );
  camera.position.set(0, 1.2, 5);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(sceneElement.clientWidth, sceneElement.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  sceneElement.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xc9ddff, 0x18202d, 2));

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.5);
  keyLight.position.set(3, 4, 5);
  scene.add(keyLight);

  const bodyGeometry = new THREE.BoxGeometry(1.5, 0.55, 2.5);
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0xc99b45,
    metalness: 0.72,
    roughness: 0.28,
  });
  const carBody = new THREE.Mesh(bodyGeometry, bodyMaterial);
  carBody.position.y = 0.15;
  scene.add(carBody);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.05, 0.48, 1.1),
    new THREE.MeshStandardMaterial({
      color: 0x26384f,
      metalness: 0.35,
      roughness: 0.2,
    }),
  );
  cabin.position.set(0, 0.62, -0.12);
  scene.add(cabin);

  const wheelGeometry = new THREE.CylinderGeometry(0.29, 0.29, 0.2, 24);
  const wheelMaterial = new THREE.MeshStandardMaterial({
    color: 0x101318,
    roughness: 0.88,
  });
  const wheels: THREE.Mesh[] = [];

  for (const x of [-0.82, 0.82]) {
    for (const z of [-0.78, 0.78]) {
      const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, -0.12, z);
      scene.add(wheel);
      wheels.push(wheel);
    }
  }

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshStandardMaterial({ color: 0x111a25, roughness: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.48;
  scene.add(floor);

  const grid = new THREE.GridHelper(80, 40, 0x53657a, 0x263445);
  grid.position.y = -0.465;
  scene.add(grid);

  const clock = new THREE.Clock();

  function resize() {
    const width = sceneElement.clientWidth;
    const height = sceneElement.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  }

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  const sceneResizeObserver = new ResizeObserver(resize);
  sceneResizeObserver.observe(sceneElement);

  statusElement.textContent = 'Motor 3D funcionando';

  // Diagnóstico leve: atualização em intervalos para não pesar no loop de renderização.
  const diagnosticsButton = document.createElement('button');
  diagnosticsButton.className = 'diagnostics-toggle';
  diagnosticsButton.type = 'button';
  diagnosticsButton.textContent = 'FPS';
  diagnosticsButton.setAttribute('aria-expanded', 'false');

  const diagnosticsPanel = document.createElement('section');
  diagnosticsPanel.className = 'diagnostics-panel';
  diagnosticsPanel.hidden = true;
  diagnosticsPanel.setAttribute('aria-live', 'polite');
  diagnosticsPanel.innerHTML = `
    <div class="diagnostics-heading">
      <strong>DIAGNÓSTICO</strong>
      <span class="diagnostics-live">AO VIVO</span>
    </div>
    <div class="diagnostics-grid">
      <div><span>FPS</span><strong data-metric="fps">—</strong></div>
      <div><span>QUADRO MÉDIO</span><strong data-metric="frame">—</strong></div>
      <div><span>RESOLUÇÃO</span><strong data-metric="resolution">—</strong></div>
      <div><span>PIXEL RATIO</span><strong data-metric="pixelRatio">—</strong></div>
      <div><span>CHAMADAS</span><strong data-metric="calls">—</strong></div>
      <div><span>TRIÂNGULOS</span><strong data-metric="triangles">—</strong></div>
    </div>
    <p class="diagnostics-note" data-metric="device"></p>
  `;

  sceneElement.append(diagnosticsButton, diagnosticsPanel);
  diagnosticsButton.addEventListener('click', () => {
    const isOpening = diagnosticsPanel.hidden;
    diagnosticsPanel.hidden = !isOpening;
    diagnosticsButton.setAttribute('aria-expanded', String(isOpening));
    diagnosticsButton.textContent = isOpening ? 'Fechar diagnóstico' : 'FPS';
  });

  const metric = (name: string) =>
    diagnosticsPanel.querySelector<HTMLElement>(`[data-metric="${name}"]`);

  let frameCount = 0;
  let lastSample = performance.now();
  let frameTimeTotal = 0;
  let lastFrame = lastSample;

  const updateDiagnostics = (now: number) => {
    frameCount += 1;
    frameTimeTotal += now - lastFrame;
    lastFrame = now;

    const sampleDuration = now - lastSample;
    if (sampleDuration < 500) return;

    const fps = Math.round((frameCount * 1000) / sampleDuration);
    const averageFrame = frameTimeTotal / Math.max(frameCount, 1);
    const pixelRatio = renderer.getPixelRatio();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());

    metric('fps')!.textContent = String(fps);
    metric('frame')!.textContent = `${averageFrame.toFixed(1)} ms`;
    metric('resolution')!.textContent = `${Math.round(size.x)} × ${Math.round(size.y)}`;
    metric('pixelRatio')!.textContent = pixelRatio.toFixed(2);
    metric('calls')!.textContent = String(renderer.info.render.calls);
    metric('triangles')!.textContent = renderer.info.render.triangles.toLocaleString('pt-BR');
    metric('device')!.textContent = `Tela: ${window.innerWidth} × ${window.innerHeight} · WebGL ${renderer.capabilities.isWebGL2 ? '2' : '1'}`;

    frameCount = 0;
    frameTimeTotal = 0;
    lastSample = now;
  };

  renderer.setAnimationLoop(() => {
    const elapsed = clock.getElapsedTime();
    updateDiagnostics(performance.now());
    carBody.rotation.y = Math.sin(elapsed * 0.55) * 0.16;
    cabin.rotation.y = carBody.rotation.y;
    wheels.forEach((wheel) => {
      wheel.rotation.x = elapsed * 0.5;
    });
    renderer.render(scene, camera);
  });
} catch (error) {
  console.error(error);
  statusElement.textContent = 'Falha ao iniciar o WebGL. Consulte o console.';
  statusElement.parentElement?.classList.add('error');
}
