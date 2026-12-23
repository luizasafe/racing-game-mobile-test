import * as THREE from 'three';
import './style.css';
import { VehiclePhysics } from './physics/VehiclePhysics';
import { TouchControls } from './input/TouchControls';
import { TiltSteering } from './input/TiltSteering';
import { TelemetryRecorder } from './diagnostics/TelemetryRecorder';
import { formatLapTime, LapTimer, type TrackGate } from './racing/LapTimer';

const mount = document.querySelector<HTMLDivElement>('#scene');
const status = document.querySelector<HTMLSpanElement>('#status');
if (!mount || !status) throw new Error('Elementos principais não encontrados.');
const sceneElement: HTMLDivElement = mount;
sceneElement.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('selectstart', (e) => e.preventDefault());
document.addEventListener('dragstart', (e) => e.preventDefault());

// O Safari iOS pode abrir a lupa em um double-tap-and-hold mesmo com
// user-select desativado. Cancelamos apenas o toque que inicia o segundo tap;
// os controles recebem touchstart diretamente para manter a pilotagem funcional.
let lastTouchStart = 0;
document.addEventListener('touchstart', (event) => {
  // Impede a lupa/seleção do Safari quando um segundo dedo entra na tela,
  // sem impedir que o touchstart continue chegando ao botão pressionado.
  if (event.touches.length > 1) {
    if (event.cancelable) event.preventDefault();
    return;
  }
  if (event.touches.length !== 1) return;
  const now = performance.now();
  if (now - lastTouchStart < 500 && event.cancelable) {
    event.preventDefault();
  }
  lastTouchStart = now;
}, { capture: true, passive: false });
const statusElement: HTMLSpanElement = status;
const loadedVersion = __APP_VERSION__;
const loadedCommitId = __COMMIT_ID__;
const buildInfo = document.querySelector<HTMLDivElement>('#build-info');
const updateNotice = document.querySelector<HTMLDivElement>('#update-notice');
const updateButton = document.querySelector<HTMLButtonElement>('#update-now');
if (buildInfo) buildInfo.textContent = `v${loadedVersion} · commit ${loadedCommitId}`;
const releaseVersion = document.querySelector<HTMLElement>('#release-version-number');
if (releaseVersion) releaseVersion.textContent = `VERSÃO ${loadedVersion}`;
document.title = `Racing Lab v${loadedVersion}`;

async function startGame() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#91a9bc');
  scene.fog = new THREE.Fog('#91a9bc', 75, 170);
  const camera = new THREE.PerspectiveCamera(58, sceneElement.clientWidth / Math.max(sceneElement.clientHeight, 1), 0.1, 220);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(sceneElement.clientWidth, sceneElement.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sceneElement.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xdcecff, 0x526044, 2));
  const sun = new THREE.DirectionalLight(0xfff0d5, 2.8);
  sun.position.set(-30, 50, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -55; sun.shadow.camera.right = 55;
  sun.shadow.camera.top = 55; sun.shadow.camera.bottom = -55;
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ color: 0x526b45, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.12; ground.receiveShadow = true; scene.add(ground);

  const trackRadiusX = 34, trackRadiusZ = 21, roadWidth = 9, count = 160;
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= count; i++) {
    const a = i / count * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(a) * trackRadiusX, 0, Math.sin(a) * trackRadiusZ));
  }
  const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal');
  const createGate = (t: number): TrackGate => {
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    return { x: point.x, z: point.z, tangentX: tangent.x, tangentZ: tangent.z };
  };
  const finishGate = createGate(0);
  const lapCheckpoints = [0.25, 0.5, 0.75].map(createGate);

  const checkpointLineMaterial = new THREE.MeshStandardMaterial({
    color: 0xf2c94c,
    emissive: 0x6b4b08,
    emissiveIntensity: 0.35,
    roughness: 0.7,
  });
  const drawTrackLine = (gate: TrackGate, material: THREE.Material, depth: number) => {
    const line = new THREE.Mesh(new THREE.BoxGeometry(roadWidth, 0.035, depth), material);
    line.position.set(gate.x, 0.065, gate.z);
    line.rotation.y = Math.atan2(-gate.tangentZ, gate.tangentX) + Math.PI / 2;
    line.receiveShadow = true;
    scene.add(line);
  };
  lapCheckpoints.forEach((gate) => drawTrackLine(gate, checkpointLineMaterial, 0.2));

  const finishSide = new THREE.Vector3(-finishGate.tangentZ, 0, finishGate.tangentX);
  const finishAngle = Math.atan2(-finishGate.tangentZ, finishGate.tangentX) + Math.PI / 2;
  const finishMaterials = [
    new THREE.MeshBasicMaterial({ color: 0xf4f4ef }),
    new THREE.MeshBasicMaterial({ color: 0x20242a }),
  ];
  for (let tile = 0; tile < 12; tile++) {
    const offset = -roadWidth / 2 + (tile + 0.5) * roadWidth / 12;
    const checker = new THREE.Mesh(
      new THREE.BoxGeometry(roadWidth / 12, 0.04, 0.42),
      finishMaterials[tile % 2],
    );
    checker.position.set(
      finishGate.x + finishSide.x * offset,
      0.07,
      finishGate.z + finishSide.z * offset,
    );
    checker.rotation.y = finishAngle;
    scene.add(checker);
  }
  const vertices: number[] = [], indices: number[] = [];
  for (let i = 0; i <= count; i++) {
    const p = curve.getPointAt(i / count), tangent = curve.getTangentAt(i / count).normalize();
    const side = new THREE.Vector3(-tangent.z, 0, tangent.x);
    const left = p.clone().addScaledVector(side, roadWidth / 2);
    const right = p.clone().addScaledVector(side, -roadWidth / 2);
    vertices.push(left.x, .02, left.z, right.x, .02, right.z);
    if (i < count) { const n = i * 2; indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
  }
  const roadGeometry = new THREE.BufferGeometry();
  roadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  roadGeometry.setIndex(indices); roadGeometry.computeVertexNormals();
  const road = new THREE.Mesh(roadGeometry, new THREE.MeshStandardMaterial({ color: 0x30343a, roughness: .95, side: THREE.DoubleSide }));
  road.receiveShadow = true; scene.add(road);

  const white = new THREE.MeshStandardMaterial({ color: 0xe9e5d9 });
  const red = new THREE.MeshStandardMaterial({ color: 0xc94c3e });
  const dash = new THREE.MeshBasicMaterial({ color: 0xb8b8ad });
  for (const sign of [-1, 1]) for (let i = 0; i < 64; i++) {
    const p = curve.getPointAt(i / 64), t = curve.getTangentAt(i / 64).normalize();
    const side = new THREE.Vector3(-t.z, 0, t.x);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(1.45, .12, .72), i % 2 ? red : white);
    curb.position.copy(p).addScaledVector(side, sign * (roadWidth / 2 + .38));
    curb.position.y = .08; curb.rotation.y = Math.atan2(-t.z, t.x); scene.add(curb);
  }
  for (let i = 0; i < 80; i += 2) {
    const p = curve.getPointAt(i / 80), t = curve.getTangentAt(i / 80);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(1.1, .025, .1), dash);
    mark.position.set(p.x, .05, p.z); mark.rotation.y = Math.atan2(-t.z, t.x); scene.add(mark);
  }

  const barrierMaterial = new THREE.MeshStandardMaterial({ color: 0xd7d9d4 });
  for (const side of [-1, 1]) for (let i = 0; i < 120; i++) {
    const a = i / 120 * Math.PI * 2, next = (i + 1) / 120 * Math.PI * 2;
    const rx = trackRadiusX + side * (roadWidth / 2 + .62);
    const rz = trackRadiusZ + side * (roadWidth / 2 + .62);
    const x = Math.cos(a) * rx, z = Math.sin(a) * rz;
    const nx = Math.cos(next) * rx, nz = Math.sin(next) * rz;
    const dx = nx - x, dz = nz - z;
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(dx, dz) + .12, .75, .56), barrierMaterial);
    barrier.position.set((x + nx) / 2, .48, (z + nz) / 2);
    barrier.rotation.y = Math.atan2(-dz, dx);
    barrier.castShadow = true; scene.add(barrier);
  }

  const treeTrunkMaterial = new THREE.MeshStandardMaterial({ color: 0x5b4632 });
  const foliageMaterial = new THREE.MeshStandardMaterial({ color: 0x294b35 });
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2, x = Math.cos(a) * 53, z = Math.sin(a) * 39;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.22, .3, 2, 7), treeTrunkMaterial);
    trunk.position.set(x, 1, z); scene.add(trunk);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), foliageMaterial);
    crown.position.set(x, 2.5, z); crown.scale.y = 1.15; crown.castShadow = true; scene.add(crown);
  }

  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xc99b45, metalness: .7, roughness: .26 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x182536, metalness: .4, roughness: .22 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x8da9bd, metalness: .3, roughness: .18 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x111419, roughness: .95 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9c0c5, metalness: .8, roughness: .25 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, .5, 4.2), paint);
  body.position.y = .72; car.add(body);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.95, .2, 1.3), paint);
  hood.position.set(0, .98, -1.35); car.add(hood);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, .78, 1.9), dark);
  cabin.position.set(0, 1.28, .12); car.add(cabin);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.48, .56, .06), glass);
  windshield.position.set(0, 1.34, -.84); windshield.rotation.x = -.18; car.add(windshield);
  const rearGlass = windshield.clone(); rearGlass.position.z = 1.08; rearGlass.rotation.x = .18; car.add(rearGlass);
  const wheels: THREE.Mesh[] = [];
  for (const x of [-1.02, 1.02]) for (const z of [-1.35, 1.35]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.43, .43, .28, 20), rubber);
    wheel.rotation.z = Math.PI / 2; wheel.position.set(x, .48, z); car.add(wheel); wheels.push(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .3, 16), metal);
    hub.rotation.z = Math.PI / 2; hub.position.copy(wheel.position); car.add(hub);
  }
  const head = new THREE.MeshStandardMaterial({ color: 0xfff0bd, emissive: 0xffd77b, emissiveIntensity: .5 });
  for (const x of [-.68, .68]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(.42, .14, .06), head);
    lamp.position.set(x, .82, -2.12); car.add(lamp);
  }
  const tail = new THREE.MeshStandardMaterial({ color: 0xb8322d, emissive: 0x5c0805 });
  for (const x of [-.68, .68]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(.42, .14, .06), tail);
    lamp.position.set(x, .82, 2.12); car.add(lamp);
  }
  car.traverse((object) => { if (object instanceof THREE.Mesh) object.castShadow = true; });
  scene.add(car);

  statusElement.textContent = 'Preparando física Rapier…';
  const vehicle = await VehiclePhysics.create(vertices, indices, trackRadiusX, trackRadiusZ, roadWidth);
  const controls = new TouchControls();
  const tiltSteering = new TiltSteering(controls);
  sceneElement.append(controls.element, tiltSteering.element, tiltSteering.toggleButton);

  const resetButton = document.createElement('button');
  resetButton.className = 'reset-button';
  resetButton.type = 'button';
  resetButton.textContent = 'REINICIAR';
  resetButton.setAttribute('aria-label', 'Reiniciar veículo');
  sceneElement.appendChild(resetButton);
  resetButton.addEventListener('click', () => {
    vehicle.reset();
    lapTimer.resetRun();
    recorder.addEvent('vehicle_reset');
    controls.releaseAll();
    statusElement.textContent = 'Veículo reiniciado';
  });

  const lapTimer = new LapTimer(finishGate, lapCheckpoints, roadWidth / 2 + 0.9);
  const lapDisplay = document.createElement('div');
  lapDisplay.className = 'lap-display';
  lapDisplay.innerHTML = `<div><span>VOLTA</span><strong data-lap>—</strong></div>
    <div><span>TEMPO</span><strong data-lap-time>00:00.000</strong></div>
    <div><span>ÚLTIMA</span><strong data-last-lap>--:--.---</strong></div>
    <div><span>MELHOR</span><strong data-best-lap>--:--.---</strong></div>`;
  sceneElement.appendChild(lapDisplay);
  const lapNumberElement = lapDisplay.querySelector<HTMLElement>('[data-lap]')!;
  const lapTimeElement = lapDisplay.querySelector<HTMLElement>('[data-lap-time]')!;
  const lastLapElement = lapDisplay.querySelector<HTMLElement>('[data-last-lap]')!;
  const bestLapElement = lapDisplay.querySelector<HTMLElement>('[data-best-lap]')!;
  let lastLapUiUpdate = 0;

  const speedDisplay = document.createElement('div');
  speedDisplay.className = 'speed-display';
  speedDisplay.innerHTML = '<strong data-speed>0</strong><span>KM/H</span>';
  sceneElement.appendChild(speedDisplay);

  const offset = new THREE.Vector3(0, 7.5, 12.5);
  const desiredCamera = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const visualPosition = new THREE.Vector3();
  const visualQuaternion = new THREE.Quaternion();
  const clock = new THREE.Clock();

  function resize() {
    const w = sceneElement.clientWidth, h = sceneElement.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(sceneElement);

  const diagnosticsButton = document.createElement('button');
  diagnosticsButton.className = 'diagnostics-toggle';
  diagnosticsButton.type = 'button';
  diagnosticsButton.textContent = 'FPS';
  diagnosticsButton.setAttribute('aria-expanded', 'false');
  const diagnosticsPanel = document.createElement('section');
  diagnosticsPanel.className = 'diagnostics-panel';
  diagnosticsPanel.hidden = true;
  diagnosticsPanel.innerHTML = `<div class="diagnostics-heading"><strong>DIAGNÓSTICO</strong><span class="diagnostics-live">AO VIVO</span></div>
    <div class="diagnostics-grid">
    <div><span>FPS</span><strong data-m="fps">—</strong></div><div><span>QUADRO MÉDIO</span><strong data-m="frame">—</strong></div>
    <div><span>RESOLUÇÃO</span><strong data-m="resolution">—</strong></div><div><span>PIXEL RATIO</span><strong data-m="ratio">—</strong></div>
    <div><span>CHAMADAS</span><strong data-m="calls">—</strong></div><div><span>TRIÂNGULOS</span><strong data-m="triangles">—</strong></div></div>
    <p class="diagnostics-note" data-m="device"></p>`;
  sceneElement.append(diagnosticsButton, diagnosticsPanel);
  const recorder = new TelemetryRecorder({ version: loadedVersion, commitId: loadedCommitId });
  const telemetryControls = document.createElement('div');
  telemetryControls.className = 'telemetry-controls';
  telemetryControls.innerHTML = `
    <div class="telemetry-heading"><strong>GRAVADOR DE PILOTAGEM</strong><span data-telemetry-status>● GRAVANDO</span></div>
    <p data-telemetry-summary>Registrando comandos e movimento do carro automaticamente.</p>
    <div class="telemetry-actions">
      <button type="button" data-telemetry-toggle>PAUSAR</button>
      <button type="button" data-telemetry-copy>FINALIZAR E COPIAR</button>
    </div>
    <button class="telemetry-new" type="button" data-telemetry-new hidden>INICIAR NOVA SESSÃO</button>
  `;
  diagnosticsPanel.appendChild(telemetryControls);
  const telemetryStatus = telemetryControls.querySelector<HTMLElement>('[data-telemetry-status]')!;
  const telemetrySummary = telemetryControls.querySelector<HTMLElement>('[data-telemetry-summary]')!;
  const telemetryToggle = telemetryControls.querySelector<HTMLButtonElement>('[data-telemetry-toggle]')!;
  const telemetryCopy = telemetryControls.querySelector<HTMLButtonElement>('[data-telemetry-copy]')!;
  const telemetryNew = telemetryControls.querySelector<HTMLButtonElement>('[data-telemetry-new]')!;

  function refreshTelemetryPanel(message?: string) {
    const summary = recorder.getSummary();
    telemetryStatus.textContent = summary.recording ? '● GRAVANDO' : 'Ⅱ PAUSADO';
    telemetryStatus.classList.toggle('is-recording', summary.recording);
    telemetrySummary.textContent = message ??
      `${summary.samples.toLocaleString('pt-BR')} amostras · ${summary.events.toLocaleString('pt-BR')} eventos · ${Math.floor(summary.durationMs / 1000)} s`;
    telemetryToggle.textContent = summary.recording ? 'PAUSAR' : 'RETOMAR';
    telemetryCopy.textContent = summary.recording ? 'FINALIZAR E COPIAR' : 'COPIAR RELATÓRIO';
    telemetryNew.hidden = summary.recording;
  }

  telemetryToggle.addEventListener('click', () => {
    if (recorder.isRecording()) recorder.stop();
    else recorder.resume();
    refreshTelemetryPanel();
  });
  telemetryCopy.addEventListener('click', async () => {
    recorder.stop();
    refreshTelemetryPanel('Preparando relatório…');
    const report = recorder.export();
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API indisponível');
      await navigator.clipboard.writeText(report);
      refreshTelemetryPanel('Relatório copiado! Agora é só colar aqui na conversa.');
    } catch {
      refreshTelemetryPanel('Não foi possível copiar automaticamente. Tente novamente pelo Safari em uma conexão segura.');
    }
  });
  telemetryNew.addEventListener('click', () => {
    recorder.clearAndRestart();
    refreshTelemetryPanel();
  });
  refreshTelemetryPanel();
  window.setInterval(() => {
    if (recorder.isRecording()) refreshTelemetryPanel();
  }, 2000);
  diagnosticsButton.addEventListener('click', () => {
    diagnosticsPanel.hidden = !diagnosticsPanel.hidden;
    if (!diagnosticsPanel.hidden) tiltSteering.setPanelOpen(false);
    diagnosticsButton.setAttribute('aria-expanded', String(!diagnosticsPanel.hidden));
    diagnosticsButton.textContent = diagnosticsPanel.hidden ? 'FPS' : 'FECHAR';
  });
  const metric = (key: string) => diagnosticsPanel.querySelector<HTMLElement>(`[data-m="${key}"]`);
  let frames = 0, last = performance.now(), total = 0, lastFrame = last;
  const speedElement = speedDisplay.querySelector<HTMLElement>('[data-speed]')!;
  let currentSpeedKmh = 0;
  let wasAccelerating = false;
  let pendingCommitId: string | null = null;

  function refreshUpdateNotice() {
    if (!updateNotice || !updateButton) return;
    const canUpdate = pendingCommitId !== null && currentSpeedKmh < 1;
    updateNotice.hidden = !canUpdate;
    if (canUpdate) updateButton.textContent = 'Atualizar agora';
  }

  async function checkForUpdate() {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!response.ok) return;
      const remoteVersion: unknown = await response.json();
      if (
        typeof remoteVersion !== 'object' ||
        remoteVersion === null ||
        !('commitId' in remoteVersion) ||
        typeof remoteVersion.commitId !== 'string' ||
        remoteVersion.commitId.length === 0
      ) return;
      if (remoteVersion.commitId !== loadedCommitId) {
        pendingCommitId = remoteVersion.commitId;
        refreshUpdateNotice();
      }
    } catch {
      // Offline ou falha temporária: não interromper a pilotagem.
    }
  }

  updateButton?.addEventListener('click', () => {
    if (!pendingCommitId || currentSpeedKmh >= 1) return;
    const target = new URL(window.location.href);
    target.search = '';
    target.searchParams.set('v', pendingCommitId);
    window.location.replace(target.toString());
  });

  void checkForUpdate();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate();
  });
  window.setInterval(() => void checkForUpdate(), 5 * 60 * 1000);

  statusElement.textContent = 'Pronto para pilotar';
  document.querySelector('#app')?.classList.add('is-ready');
  renderer.setAnimationLoop(() => {
    const delta = Math.min(clock.getDelta(), .1);
    const input = controls.getInput();
    input.steering = tiltSteering.getSteering(delta);
    if (input.accelerate && !wasAccelerating) tiltSteering.setPanelOpen(false);
    wasAccelerating = input.accelerate;
    const state = vehicle.update(delta, input);
    recorder.sample(delta, state, input);
    visualPosition.set(state.position.x, state.position.y - .72, state.position.z);
    visualQuaternion.set(state.rotation.x, state.rotation.y, state.rotation.z, state.rotation.w);
    car.position.copy(visualPosition);
    car.quaternion.copy(visualQuaternion);
    currentSpeedKmh = Math.abs(state.speedKmh);
    speedElement.textContent = String(Math.round(state.speedKmh));
    const lapState = lapTimer.update(state.position, delta);
    const lapNow = performance.now();
    if (lapNow - lastLapUiUpdate >= 100) {
      lapNumberElement.textContent = lapState.lap === 0 ? '—' : String(lapState.lap);
      lapTimeElement.textContent = formatLapTime(lapState.elapsedMs);
      lastLapElement.textContent = formatLapTime(lapState.lastLapMs);
      bestLapElement.textContent = formatLapTime(lapState.bestLapMs);
      lastLapUiUpdate = lapNow;
    }
    refreshUpdateNotice();

    const speedRatio = Math.min(Math.abs(state.speedKmh) / 160, 1);
    const dynamicOffset = offset.clone();
    dynamicOffset.y += speedRatio * 1.1;
    dynamicOffset.z += speedRatio * 2.0;
    const steerLean = (input.steering ?? (Number(input.right) - Number(input.left))) * 0.35;
    dynamicOffset.x += steerLean;
    const followOffset = dynamicOffset.applyQuaternion(visualQuaternion);
    desiredCamera.copy(visualPosition).add(followOffset);
    camera.position.lerp(desiredCamera, 1 - Math.exp(-4.5 * delta));
    lookTarget.copy(visualPosition).add(new THREE.Vector3(0, .8, -2.2).applyQuaternion(visualQuaternion));
    camera.lookAt(lookTarget);

    const now = performance.now();
    frames++; total += now - lastFrame; lastFrame = now;
    if (now - last >= 600) {
      const duration = now - last, size = renderer.getDrawingBufferSize(new THREE.Vector2());
      metric('fps')!.textContent = String(Math.round(frames * 1000 / duration));
      metric('frame')!.textContent = `${(total / frames).toFixed(1)} ms`;
      metric('resolution')!.textContent = `${Math.round(size.x)} × ${Math.round(size.y)}`;
      metric('ratio')!.textContent = renderer.getPixelRatio().toFixed(2);
      metric('calls')!.textContent = String(renderer.info.render.calls);
      metric('triangles')!.textContent = renderer.info.render.triangles.toLocaleString('pt-BR');
      metric('device')!.textContent = `Tela: ${innerWidth} × ${innerHeight} · WebGL ${renderer.capabilities.isWebGL2 ? '2' : '1'}`;
      frames = 0; total = 0; last = now;
    }
    renderer.render(scene, camera);
  });

  window.addEventListener('pagehide', () => {
    renderer.setAnimationLoop(null);
    recorder.persist();
    controls.dispose();
    tiltSteering.dispose();
    vehicle.dispose();
    resizeObserver.disconnect();
    renderer.dispose();
  }, { once: true });
}

startGame().catch((error: unknown) => {
  console.error(error);
  statusElement.textContent = 'Falha ao iniciar a física. Atualize a página.';
  document.querySelector('#app')?.classList.remove('is-ready');
  statusElement.parentElement?.classList.add('error');
});
