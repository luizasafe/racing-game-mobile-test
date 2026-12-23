import * as THREE from 'three';
import './style.css';
import { ClassicVehicle } from './physics/ClassicVehicle';
import { GT3, Gt3Vehicle } from './physics/Gt3Vehicle';
import { TouchControls } from './input/TouchControls';
import { TiltSteering } from './input/TiltSteering';
import { TelemetryRecorder } from './diagnostics/TelemetryRecorder';
import { formatLapTime, LapTimer } from './racing/LapTimer';
import { createInterlagos } from './tracks/Track';
import { addTrackScene } from './tracks/TrackScene';
import { EngineAudio } from './audio/EngineAudio';
import { ChaseCamera } from './camera/ChaseCamera';
import { Gt3Car } from './vehicles/Gt3Car';
import { createSky } from './tracks/Surroundings';
import { SettingsMenu, settingsRow } from './ui/SettingsMenu';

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
  // No menu de opções, toques rápidos em sequência precisam funcionar.
  if ((event.target as Element).closest('.gear-button, .settings-overlay')) return;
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
  scene.fog = new THREE.Fog('#a9bccb', 220, 900);
  scene.background = new THREE.Color('#a9bccb');
  const sky = createSky('#a9bccb');
  scene.add(sky);
  const camera = new THREE.PerspectiveCamera(58, sceneElement.clientWidth / Math.max(sceneElement.clientHeight, 1), 0.3, 960);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(sceneElement.clientWidth, sceneElement.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sceneElement.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xdcecff, 0x526044, 2));
  const sun = new THREE.DirectionalLight(0xfff0d5, 2.8);
  const sunOffset = new THREE.Vector3(-30, 50, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -55; sun.shadow.camera.right = 55;
  sun.shadow.camera.top = 55; sun.shadow.camera.bottom = -55;
  scene.add(sun, sun.target);

  const track = createInterlagos();
  addTrackScene(scene, track);

  const carVisual = new Gt3Car(renderer);
  const car = carVisual.object;
  scene.add(car);

  statusElement.textContent = 'Preparando física Rapier…';
  const classicCar = new URLSearchParams(window.location.search).get('carro') === 'antigo';
  const vehicle = await (classicCar ? ClassicVehicle : Gt3Vehicle).create(track);
  const controls = new TouchControls();
  const tiltSteering = new TiltSteering(controls);
  sceneElement.append(controls.element);
  const engineAudio = new EngineAudio(sceneElement);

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

  const lapTimer = new LapTimer(track.finish, track.checkpoints, track.gateHalfWidth, `racing-lab-best-lap-${track.id}-v2`);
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
  speedDisplay.innerHTML = '<strong data-speed>0</strong><span>KM/H</span><strong class="gear" data-gear hidden></strong><i class="revs" data-revs hidden></i>';
  sceneElement.appendChild(speedDisplay);

  const chaseCamera = new ChaseCamera(camera);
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
  diagnosticsButton.type = 'button';
  diagnosticsButton.className = 'diagnostics-toggle';
  const diagnosticsPanel = document.createElement('section');
  diagnosticsPanel.className = 'diagnostics-panel';
  diagnosticsPanel.hidden = true;
  diagnosticsPanel.innerHTML = `<div class="diagnostics-heading"><strong>DIAGNÓSTICO</strong><span class="diagnostics-live">AO VIVO</span></div>
    <div class="diagnostics-grid">
    <div><span>FPS</span><strong data-m="fps">—</strong></div><div><span>QUADRO MÉDIO</span><strong data-m="frame">—</strong></div>
    <div><span>RESOLUÇÃO</span><strong data-m="resolution">—</strong></div><div><span>PIXEL RATIO</span><strong data-m="ratio">—</strong></div>
    <div><span>CHAMADAS</span><strong data-m="calls">—</strong></div><div><span>TRIÂNGULOS</span><strong data-m="triangles">—</strong></div></div>
    <p class="diagnostics-note" data-m="device"></p>`;
  sceneElement.append(diagnosticsPanel);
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
  // Menu da engrenagem. Enquanto ele está aberto, o carro e o cronômetro param.
  let paused = false;
  const menu = new SettingsMenu(sceneElement, (open) => {
    paused = open;
    controls.releaseAll();
    if (!open) refreshUpdateNotice();
  });
  engineAudio.toggleButton.style.cssText = '';
  diagnosticsButton.addEventListener('click', () => {
    diagnosticsPanel.hidden = !diagnosticsPanel.hidden;
    refreshDiagnosticsButton();
  });
  function refreshDiagnosticsButton() {
    diagnosticsButton.setAttribute('aria-pressed', String(!diagnosticsPanel.hidden));
    diagnosticsButton.textContent = diagnosticsPanel.hidden ? 'MOSTRAR' : 'ESCONDER';
  }
  refreshDiagnosticsButton();
  menu.add(0, settingsRow('Som', engineAudio.toggleButton), tiltSteering.element);
  menu.add(1, settingsRow('FPS na pista', diagnosticsButton), telemetryControls);
  const metric = (key: string) => diagnosticsPanel.querySelector<HTMLElement>(`[data-m="${key}"]`);
  let frames = 0, last = performance.now(), total = 0, lastFrame = last;
  const speedElement = speedDisplay.querySelector<HTMLElement>('[data-speed]')!;
  const gearElement = speedDisplay.querySelector<HTMLElement>('[data-gear]')!;
  const revsElement = speedDisplay.querySelector<HTMLElement>('[data-revs]')!;
  gearElement.hidden = revsElement.hidden = classicCar;
  let currentSpeedKmh = 0;
  let state: ReturnType<typeof vehicle.update> | undefined;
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
    const running = !paused || !state;
    if (running) state = vehicle.update(delta, input);
    state = state!;
    // Pausado: o motor fica em marcha lenta.
    engineAudio.update(delta, paused ? { ...state, speedKmh: 0, drivetrain: undefined } : state, paused ? { ...input, accelerate: false } : input);
    if (running) recorder.sample(delta, state, input);
    visualPosition.set(state.position.x, state.position.y - .72, state.position.z);
    visualQuaternion.set(state.rotation.x, state.rotation.y, state.rotation.z, state.rotation.w);
    car.position.copy(visualPosition);
    car.quaternion.copy(visualQuaternion);
    carVisual.update(delta, {
      speedKmh: state.speedKmh,
      steering: input.steering ?? (Number(input.right) - Number(input.left)),
      braking: input.brake,
      wheelTravel: state.wheelTravel,
    });
    // A sombra acompanha o carro, em passos fixos para não tremer.
    sun.target.position.set(Math.round(visualPosition.x / 4) * 4, Math.round(visualPosition.y / 4) * 4, Math.round(visualPosition.z / 4) * 4);
    sun.position.copy(sun.target.position).add(sunOffset);
    currentSpeedKmh = Math.abs(state.speedKmh);
    speedElement.textContent = String(Math.round(state.speedKmh));
    if (state.drivetrain) {
      const { gear, rpm } = state.drivetrain, revs = Math.min(1, rpm / GT3.engine.redline);
      const label = gear < 0 ? 'R' : `${gear}ª`;
      if (gearElement.textContent !== label) gearElement.textContent = label;
      revsElement.style.transform = `scaleX(${revs.toFixed(3)})`;
      revsElement.classList.toggle('is-high', revs > 0.93);
    }
    const lapState = lapTimer.update(state.position, running ? delta : 0);
    const lapNow = performance.now();
    if (lapNow - lastLapUiUpdate >= 100) {
      lapNumberElement.textContent = lapState.lap === 0 ? '—' : String(lapState.lap);
      lapTimeElement.textContent = formatLapTime(lapState.elapsedMs);
      lastLapElement.textContent = formatLapTime(lapState.lastLapMs);
      bestLapElement.textContent = formatLapTime(lapState.bestLapMs);
      lastLapUiUpdate = lapNow;
    }
    refreshUpdateNotice();

    chaseCamera.update(delta, visualPosition, visualQuaternion, state.speedKmh);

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
    engineAudio.dispose();
    vehicle.dispose();
    carVisual.dispose();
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
