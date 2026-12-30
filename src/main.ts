import * as THREE from 'three';
import './style.css';
import { ClassicVehicle } from './physics/ClassicVehicle';
import { tunedCar } from './physics/carSetup';
import { CARS, isGt3, type CarId, type Gt3Id, type HatchId } from './physics/carSpecs';
import { Gt3Vehicle } from './physics/Gt3Vehicle';
import { TouchControls } from './input/TouchControls';
import { TiltSteering } from './input/TiltSteering';
import { GamepadControls } from './input/GamepadControls';
import { KeyboardMouseControls } from './input/KeyboardMouseControls';
import './input/KeyboardMouseControls.css';
import { MenuNavigator, type MenuScreen } from './input/MenuNavigator';
import { TelemetryRecorder } from './diagnostics/TelemetryRecorder';
import { FrameBudget } from './diagnostics/FrameBudget';
import { FpsDisplay } from './diagnostics/FpsDisplay';
import { formatLapTime, LapTimer } from './racing/LapTimer';
import { createTrack, trackOutline } from './tracks/Track';
import { TRACK, TRACK_CONFIGS, type TrackId } from './tracks/trackConfigs';
import { chosenTrack, switchTrack, takeResume } from './tracks/trackChoice';
import { addTrackScene } from './tracks/TrackScene';
import { EngineAudio } from './audio/EngineAudio';
import { ChaseCamera } from './camera/ChaseCamera';
import { CockpitCamera, stickLooksBack } from './camera/CockpitCamera';
import { CameraSwitch } from './camera/CameraSwitch';
import { Rain } from './effects/Rain';
import { TyreMarks } from './effects/TyreMarks';
import { TyreSmoke } from './effects/TyreSmoke';
import { Gt3Car } from './vehicles/Gt3Car';
import { HatchCar } from './vehicles/HatchCar';
import { loadBodies } from './vehicles/bodyFile';
import type { CarVisual } from './vehicles/CarVisual';
import { CATEGORIES, type CareerEvent, type Category } from './career/careerData';
import { CareerProgress } from './career/CareerProgress';
import { CareerPanel, unlockHint } from './career/CareerPanel';
import { PLAYER, pointsFor } from './career/championship';
import { teamCar, teamLivery, teamOfPilot } from './racing/teams';
import { garageView } from './career/garageCamera';
import { Atmosphere, type TimeOfDay } from './graphics/Atmosphere';
import { Headlights } from './effects/Headlights';
import { IS_COMPUTER } from './graphics/quality';
import { NOT_IN_MIRRORS } from './graphics/layers';
import { AdaptiveResolution } from './graphics/AdaptiveResolution';
import { OnlineRace } from './online/OnlineRace';
import { RaceStart, type StartSignal } from './ui/RaceStart';
import { Qualifying, type QualifyingResult } from './racing/Qualifying';
import { QualifyingPanel } from './ui/QualifyingPanel';
import { KnockoutQualifying, lapPace } from './racing/KnockoutQualifying';
import { SetupWindow } from './career/SetupScreen';
import { KnockoutPanel } from './ui/KnockoutPanel';
import { TimeTrialPanel, seconds } from './ui/TimeTrialPanel';
import { Flashback, type Moment } from './racing/Flashback';
import { FlashbackPanel } from './ui/FlashbackPanel';
import { RestartConfirm } from './ui/RestartConfirm';
import { TimeTrial } from './racing/TimeTrial';
import { TrialHistory } from './racing/trialHistory';
import { RaceSetup } from './ui/RaceSetup';
import { RaceResultPanel } from './ui/RaceResultPanel';
import { DRY, WET } from './racing/roadGrip';
import { RaceSession } from './racing/RaceSession';
import { createOdometer } from './racing/trackPosition';
import { SpeedTrap } from './racing/speedTrap';
import { SpeedTrapPanel } from './ui/SpeedTrapPanel';
import { ProximityRadar } from './ui/ProximityRadar';
import { nearbyCars } from './racing/proximity';
import { TyreSystem } from './racing/TyreSystem';
import { TyrePanel } from './ui/TyrePanel';
import { ScreenTransition } from './ui/ScreenTransition';
import { GraphicsOptions } from './ui/GraphicsOptions';
import { dressShowroom, pulseShowroomMap } from './lobby/showroomHud';
import { Lobby, type LobbyView } from './lobby/Lobby';
import { GARAGE_CARS, GARAGE_IDS, GarageScreen } from './lobby/GarageScreen';
import { savedSwitch, SettingsMenu, settingsRow } from './ui/SettingsMenu';
import { BrakeReverse } from './input/BrakeReverse';
import { Rumble } from './input/Rumble';
import { LapPanel } from './ui/LapPanel';
import { FastestLap } from './racing/FastestLap';
import { FastestLapNotice } from './ui/FastestLapNotice';
import { FinalLapNotice } from './ui/FinalLapNotice';
import { DriveHud } from './ui/DriveHud';
import { LayoutEditor } from './ui/LayoutEditor';
import { Bindings, type Device } from './input/bindings';
import { BindingsPanel } from './ui/BindingsPanel';
import { ControlSettings } from './ui/ControlSettings';
import { TimingTower, type TowerCar } from './ui/TimingTower';
import { setupFullscreen } from './ui/fullscreen';
import { CarColour } from './ui/CarColour';
import { CAR_COLOURS, teamFor } from './vehicles/carColours';
import { showInstallGate } from './ui/InstallGate';
import { BrakingGuide } from './racing/BrakingGuide';
import { createRivalCar, Rival } from './racing/Rival';
import { PILOT_NAMES, RivalPack } from './racing/RivalPack';
import { DrivingAssists } from './racing/DrivingAssists';
import { guideLimits } from './racing/carLimits';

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
// Onde o último toque começou e se virou um arrasto (rolagem de lista).
let touchX = 0, touchY = 0, dragged = false;
document.addEventListener('touchmove', (event) => {
  const touch = event.touches[0];
  if (touch && Math.hypot(touch.clientX - touchX, touch.clientY - touchY) > 10) dragged = true;
}, { capture: true, passive: true });
document.addEventListener('touchstart', (event) => {
  // Impede a lupa/seleção do Safari quando um segundo dedo entra na tela,
  // sem impedir que o touchstart continue chegando ao botão pressionado.
  if (event.touches.length > 1) {
    if (event.cancelable) event.preventDefault();
    return;
  }
  if (event.touches.length !== 1) return;
  const afterDrag = dragged;
  dragged = false;
  ({ clientX: touchX, clientY: touchY } = event.touches[0]);
  // Nos menus, toques rápidos em botões (+ e -, abas, linhas) precisam funcionar.
  // Texto solto nesses menus não é botão: nele o segundo toque é cancelado, para
  // o Safari não abrir a lupa de seleção (o balão que aparecia perto de "Som").
  // Depois de um arrasto não é toque duplo: cancelar travaria a próxima rolagem.
  const target = event.target as Element;
  const inMenu = target.closest('.gear-button, .flashback-button, .flashback-panel, .knockout, .restart-confirm, .settings-overlay, .start-menu, .garage-screen, .online-panel, .race-setup, .layout-editor');
  const isControl = target.closest('button, a, input, select, textarea, label, [role="button"], [data-do]');
  const now = performance.now();
  const quick = now - lastTouchStart < 500;
  if (quick && event.cancelable && !(inMenu && (isControl || afterDrag))) {
    event.preventDefault();
  }
  lastTouchStart = now;
}, { capture: true, passive: false });
/** Decisões dos rivais por segundo, no mínimo. */
const RIVAL_RATE = 60;
/** AVANÇAR TEMPO no box: quantas vezes mais rápido. */
const BOX_FAST = 12;
/** Os carros do grid andam este tanto mais devagar que a volta da tabela (medido em Interlagos no seco e em Spa na chuva). */
const SESSION_PACE = 1.005;
const statusElement: HTMLSpanElement = status;
const fullscreenButton = setupFullscreen();
const loadedVersion = __APP_VERSION__;
const loadedCommitId = __COMMIT_ID__;
const buildInfo = document.querySelector<HTMLDivElement>('#build-info');
const updateNotice = document.querySelector<HTMLDivElement>('#update-notice');
const updateButton = document.querySelector<HTMLButtonElement>('#update-now');
if (buildInfo) buildInfo.textContent = `v${loadedVersion} · commit ${loadedCommitId}`;
const releaseVersion = document.querySelector<HTMLElement>('#release-version-number');
if (releaseVersion) releaseVersion.textContent = `VERSÃO ${loadedVersion}`;
document.title = `Racing Lab v${loadedVersion}`;
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
    .catch(() => { /* Sem o serviço o jogo funciona igual. */ });
}

/** Mais longe que isto, em metros, a água do outro carro não faz diferença. */
const SPRAY_SEEN = 140;
/** Só os mais próximos levantam água: com dez carros, os outros mal aparecem na névoa. */
const SPRAY_CARS = 3;

/** Apaga a tela de carregamento, que está no `index.html`. */
function finishBoot() {
  const boot = document.getElementById('boot');
  boot?.classList.add('is-done');
  setTimeout(() => boot?.remove(), 400);
}

async function startGame() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, sceneElement.clientWidth / Math.max(sceneElement.clientHeight, 1), 0.3, 960);
  camera.layers.enable(NOT_IN_MIRRORS);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // Cada quadro soma a cena e os retrovisores; as contagens do diagnóstico valem para tudo.
  renderer.info.autoReset = false;
  const budget = new FrameBudget(renderer.getContext());
  /** O aparelho não segurou o ritmo: retrovisores mais espaçados. */
  let economy = false;
  const graphics = new GraphicsOptions(() => {
    economy = false;
    resolution.setQuality(graphics.quality, graphics.resolution);
    if (lobby) lobby.resolution = graphics.resolution;
    applyGraphics();
  }, () => lobby?.setQuality(graphics.lobby));
  const resolution = new AdaptiveResolution(renderer, budget, () => {
    if (economy || !cameraSwitch.inside) return false;
    economy = true;
    return true;
  }, graphics.quality);
  resolution.setQuality(graphics.quality, graphics.resolution);
  renderer.setSize(sceneElement.clientWidth, sceneElement.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  sceneElement.appendChild(renderer.domElement);

  const atmosphere = new Atmosphere(renderer, scene);
  const track = createTrack(chosenTrack());
  const ground = addTrackScene(scene, track, atmosphere.reflections);
  function applyGraphics() {
    atmosphere.setShadows(graphics.shadows, graphics.quality.shadowMap);
    ground.setGrassReach(graphics.quality.grassReach);
  }
  applyGraphics();

  /** Modelo de cada carro que o jogador já usou nesta visita. */
  const carVisuals = new Map<CarId, CarVisual>([['gt3', new Gt3Car(renderer, atmosphere.reflections)]]);
  let carVisual = carVisuals.get('gt3')!;
  let car = carVisual.object;
  scene.add(car);
  const carColour = new CarColour();
  /** A sala online é criada mais abaixo; até lá, só vale a cor escolhida. */
  let onlineReady = false;

  statusElement.textContent = 'Preparando física Rapier…';
  const classicCar = new URLSearchParams(window.location.search).get('carro') === 'antigo';
  // O fundo dos menus. Enquanto ele carrega, ou se falhar, vale a vista antiga, com a pista.
  const lobby = classicCar ? null : new Lobby(renderer, GARAGE_IDS, teamOf);
  lobby?.setQuality(graphics.lobby);
  if (lobby) lobby.resolution = graphics.resolution;
  let lobbyShown = false;
  const bodies = loadBodies();
  const vehicle = await (classicCar ? ClassicVehicle : Gt3Vehicle).create(track);
  await bodies;
  // A linha é calculada com os limites do GT3; no carro antigo ela enganaria.
  const brakingGuide = classicCar ? null : new BrakingGuide(scene, track, guideLimits);
  const assists = brakingGuide ? new DrivingAssists(brakingGuide.playerLine, track.spacing) : null;
  const tyreSystem = brakingGuide && new TyreSystem(brakingGuide.line.points);
  const tyrePanel = new TyrePanel(sceneElement);
  const rival = brakingGuide && vehicle instanceof Gt3Vehicle
    ? new Rival(scene, track, brakingGuide.line, vehicle, (id) => (isGt3(id)
      ? createRivalCar(renderer, atmosphere.reflections, rivalTeam(), id)
      : new HatchCar(id, atmosphere.reflections, rivalTeam(), { cockpit: false })))
    : null;
  /** O grid da carreira GT3; os carros só são montados quando ela é aberta. */
  const pack = rival && brakingGuide && vehicle instanceof Gt3Vehicle
    ? new RivalPack(scene, track, brakingGuide.line, vehicle, rival.profile, (team, id) => (isGt3(id)
      ? createRivalCar(renderer, atmosphere.reflections, team, id)
      : new HatchCar(id, atmosphere.reflections, team, { cockpit: false })))
    : null;
  const controls = new TouchControls();
  const brakeReverse = new BrakeReverse();
  const tiltSteering = new TiltSteering(controls);
  sceneElement.append(controls.element);
  const engineAudio = new EngineAudio();

  /** Muda pista, céu, som e adversário entre seco e chuva, e o horário; só entre uma corrida e outra. */
  function setWeather(rain: boolean, time: TimeOfDay = hour) {
    if ((rain === wet && time === hour) || !(vehicle instanceof Gt3Vehicle)) return;
    const changedGrip = rain !== wet;
    wet = rain;
    hour = time;
    const night = hour === 'night';
    atmosphere.setSky(wet, hour);
    headlights.visible = tyreSmoke.night = fallingRain.night = night;
    Gt3Car.lightsOn = wet || night;
    if (!changedGrip) return;
    const grip = wet ? WET : DRY;
    vehicle.setGrip(grip);
    brakingGuide?.line.setGrip(grip.road);
    brakingGuide?.playerLine.setGrip(grip.road);
    ground.setWet(wet);
    fallingRain.visible = tyreMarks.wet = tyreSmoke.wet = engineAudio.wet = wet;
    useRecords();
  }
  /** O horário escolhido vale na corrida rápida; carreira, tomada de tempo e amigos correm à tarde. */
  const chosenHour = (): TimeOfDay => (careerRace ? careerRace.event.time ?? 'afternoon' : trial?.active || online?.connected ? 'afternoon' : timeChoice?.() ?? 'afternoon');
  /** Chuva da corrida rápida; no aleatório, vale o sorteio da última largada. */
  let drawnRain = false;
  const chosenRain = () => (rainChoice?.() === 'random' ? drawnRain : rainChoice?.() === 'rain');
  const drawRain = () => { drawnRain = Math.random() < 0.5; };
  /** Quantos adversários na corrida rápida. */
  const botCount = () => botsChoice?.read() ?? 0;
  function lineUp() {
    setWeather(careerRace ? careerRace.event.rain : online?.connected && signal ? signal.wet : chosenRain(), chosenHour());
    // O acerto vale só no campeonato e só para o jogador; nos outros modos, o carro é o de sempre.
    if (vehicle instanceof Gt3Vehicle) {
      const id = carId(), model = inSeason() && isGt3(id) ? teamCar(tunedCar(id, careerProgress.setupOf(track.id)), teamOfPilot(PLAYER).power) : CARS[id];
      vehicle.setCar(model);
      if (brakingGuide && brakingGuide.playerLine.car !== model) brakingGuide.playerLine.setCar(model);
    }
    vehicle.reset();
    if (vehicle instanceof Gt3Vehicle) vehicle.renewTyres();
    // Na segunda corrida de cada pista do campeonato, todos seguem com os pneus da primeira.
    const used = inSeason() ? careerProgress.usedTyres(careerRace!.category, wet) : null;
    tyreSystem?.reset(wet, used?.[PLAYER]);
    vehicle.setGhost(false);
    // O adversário do jogo só volta em uma largada, nunca no meio da corrida.
    // Na classificação e na tomada de tempo o jogador anda sozinho.
    // Na garagem da carreira só aparece o carro dele; nas provas, sempre há adversário.
    const alone = !!careerPanel?.isOpen || !!online?.connected || qualifying.active || knockout.active || !!trial?.active;
    const bots = careerRace ? 1 : botCount();
    // Um adversário só é o piloto que aprende com o jogador; mais que um, um grid. A carreira de GT3 tem o dela.
    const withPack = !alone && (careerRace ? !careerRace.event.level : bots > 1);
    // A vaga do jogador, de 0 (pole) em diante: a da classificação, a escolhida ou um sorteio.
    const qualified = raceSetup.qualified;
    const picked = gridChoice?.read() ?? 0;
    const slot = qualified ? qualified.slot : picked ? picked - 1 : Math.floor(Math.random() * (bots + 1));
    if (rival) {
      rival.pole = online?.connected || careerRace ? null : slot === 0 ? 'player' : 'rival';
      rival.fixedLevel = careerRace?.event.level ?? null;
    }
    rival?.setEnabled(!alone && !withPack && bots > 0);
    rival?.restart();
    if (pack) {
      pack.setEnabled(false);
      pack.level = careerRace ? null : rival!.level;
      pack.count = careerRace ? PILOT_NAMES.length : Math.max(1, bots);
      pack.playerSlot = careerRace ? qualified?.slot ?? PILOT_NAMES.length : slot;
      pack.order = qualified?.order ?? null;
      pack.step = careerRace?.event.step ?? 0;
      pack.lineup = inSeason() ? seasonCar : null;
      pack.wear = inSeason();
      pack.usedTyres = used;
      pack.setEnabled(withPack);
      pack.restart();
    }
    if (pack?.active && vehicle instanceof Gt3Vehicle) vehicle.placeAt(pack.playerSpot, 0);
    if (rival?.pole === 'rival' && rival.active && vehicle instanceof Gt3Vehicle) vehicle.placeAt(rival.secondSpot, 0);
    online?.lineUp();
    if (trial?.active) trial.place();
    session.reset(online?.connected ? signal?.laps ?? 0 : qualifying.active || knockout.active || trial?.active ? 0 : careerRace ? careerRace.event.laps : chosenLaps());
    flashback.reset();
    engineAudio.engineer.reset();
    odometer.reset();
    speedTrap.reset();
    speedTrapPanel.hide();
    tower.reset();
    fastestLap.reset();
    fastestNotice.hide();
    finalLap.hide();
    finalLapShown = false;
    lapTimer.resetRun();
    seedSectors();
    recorder.restart();
    controls.releaseAll();
    controls.stop();
    tyreMarks.lift();
    tyreSmoke.clear();
    statusElement.textContent = trial?.active ? 'Tomada de tempo' : 'No grid de largada';
  }

  let wet = false;
  let hour: TimeOfDay = 'afternoon';
  /** Prova da carreira em andamento. */
  let careerRace: { category: Category; event: CareerEvent } | null = null;
  let careerPanel: CareerPanel | null = null;
  /** A carreira mostra o carro da equipe do campeonato. */
  let showingTeam = false;
  let careerFrames = 0;
  const carId = (): CarId => (vehicle instanceof Gt3Vehicle ? vehicle.car.spec.id : 'gt3');
  const recordKey = (rain: boolean) => `racing-lab-best-lap-${TRACK.recordId}-v2${isGt3(carId()) ? '' : `-${carId()}`}${rain ? '-chuva' : ''}`;
  const lapTimer = new LapTimer(track.finish, track.checkpoints, track.gateHalfWidth, recordKey(wet));
  const trapKey = (rain: boolean) => `racing-lab-speed-trap-${TRACK.recordId}${isGt3(carId()) ? '' : `-${carId()}`}${rain ? '-chuva' : ''}`;
  const speedTrap = new SpeedTrap(track.nodes.length * track.spacing, trapKey(wet));
  const speedTrapPanel = new SpeedTrapPanel(sceneElement);
  const proximity = new ProximityRadar(sceneElement);
  /** Recordes do carro e do tempo (seco ou chuva) de agora. */
  function useRecords() {
    lapTimer.useRecord(recordKey(wet));
    speedTrap.useRecord(trapKey(wet));
    seedSectors();
  }
  function seedSectors() {
    if (!rival || !isGt3(carId())) return;
    rival.profile.wet = wet;
    lapTimer.seedSectors(rival.profile.bests);
  }
  const tower = new TimingTower(track.nodes.length * track.spacing);
  const lapPanel = new LapPanel(sceneElement, ...(rival ? [rival.noticeRow] : []), tower.element);
  const fastestLap = new FastestLap(track.nodes.length * track.spacing);
  const fastestNotice = new FastestLapNotice(sceneElement);
  const finalLap = new FinalLapNotice(sceneElement);
  let finalLapShown = false;
  let lastLapUiUpdate = 0;
  const session = new RaceSession(track.nodes.length * track.spacing);
  const odometer = createOdometer(track);
  /** Voltas e tempo que vieram de quem criou a sala. */
  let signal: StartSignal | null = null;

  const driveHud = new DriveHud(sceneElement, track, CARS.gt3.spec.engine.redline, !classicCar);

  const chaseCamera = new ChaseCamera(camera);
  const cockpitCamera = new CockpitCamera(camera);
  const cameraSwitch = new CameraSwitch(sceneElement, camera);
  const tyreMarks = new TyreMarks(scene);
  const tyreSmoke = new TyreSmoke(scene);
  const fallingRain = new Rain(scene);
  const headlights = new Headlights(scene);
  const visualPosition = new THREE.Vector3();
  const visualQuaternion = new THREE.Quaternion();
  const clock = new THREE.Clock();

  function resize() {
    const w = sceneElement.clientWidth, h = sceneElement.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.setPixelRatio(resolution.pixelRatio);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(sceneElement);

  const diagnosticsPanel = document.createElement('section');
  diagnosticsPanel.className = 'diagnostics-panel';
  diagnosticsPanel.hidden = true;
  diagnosticsPanel.innerHTML = `<div class="diagnostics-heading"><strong>DIAGNÓSTICO</strong><span class="diagnostics-live">AO VIVO</span></div>
    <div class="diagnostics-grid">
    <div><span>FPS</span><strong data-m="fps">—</strong></div><div><span>QUADRO MÉDIO</span><strong data-m="frame">—</strong></div>
    <div><span>RESOLUÇÃO</span><strong data-m="resolution">—</strong></div><div><span>PIXEL RATIO</span><strong data-m="ratio">—</strong></div>
    <div><span>CHAMADAS</span><strong data-m="calls">—</strong></div><div><span>TRIÂNGULOS</span><strong data-m="triangles">—</strong></div></div>
    <p class="diagnostics-note" data-m="budget"></p>
    <p class="diagnostics-note" data-m="device"></p>`;
  const fpsDisplay = new FpsDisplay(diagnosticsPanel);
  sceneElement.append(diagnosticsPanel, fpsDisplay.badge);
  const recorder = new TelemetryRecorder({ version: loadedVersion, commitId: loadedCommitId }, track);
  recorder.onLap = (lap) => {
    if (knockout.active) return knockoutLap(lap.lapMs);
    const result = qualifying.lap(lap.lapMs);
    if (!result) return;
    qualifyingResult = result;
    qualifyingPanel.showResult(result);
    controls.releaseAll();
    controls.stop();
    refreshPause();
  };
  const telemetryControls = document.createElement('div');
  telemetryControls.className = 'telemetry-controls';
  telemetryControls.innerHTML = `
    <div class="telemetry-heading"><strong>RELATÓRIO DA VOLTA</strong></div>
    <p data-telemetry-summary></p>
    <div class="telemetry-actions"><button type="button" data-telemetry-copy>COPIAR RELATÓRIO</button></div>
  `;
  const telemetrySummary = telemetryControls.querySelector<HTMLElement>('[data-telemetry-summary]')!;
  telemetryControls.querySelector('[data-telemetry-copy]')!.addEventListener('click', async () => {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const system = navigator.userAgent.match(/(?:iPhone )?OS (\d+[_\d]*)|Android [\d.]+/);
    const report = recorder.export([
      `Pista: ${TRACK.name}`,
      `Aparelho: ${system?.[1] ? `iOS ${system[1].replace(/_/g, '.')}` : system?.[0] ?? 'outro'} · tela ${innerWidth}×${innerHeight} @${devicePixelRatio} · render ${size.x}×${size.y} · ${renderer.info.render.triangles} triângulos, ${renderer.info.render.calls} chamadas · gráficos ${IS_COMPUTER ? 'computador' : 'celular'}, ${graphics.summary}${economy ? ' (leve)' : ''} · câmera ${cameraSwitch.inside ? 'interna' : 'externa'}${rival ? ` · adversário ${online?.connected ? 'amigos online' : rival.active ? `ligado (${rival.difficultyName})` : pack?.active ? `grid de ${pack.size} (${pack.level ?? 'carreira'})` : 'desligado'}` : ''} · ${hour === 'night' ? 'noite' : hour === 'morning' ? 'manhã' : 'tarde'}`,
      `Por quadro: ${budget.summary()} · placa: ${budget.graphicsCard}`,
    ]);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API indisponível');
      await navigator.clipboard.writeText(report);
      telemetrySummary.textContent = 'Relatório copiado! Agora é só colar na conversa.';
    } catch {
      telemetrySummary.textContent = 'Não foi possível copiar automaticamente. Tente novamente pelo Safari em uma conexão segura.';
    }
  });

  // Menu de pausa (engrenagem ou Start). Enquanto ele está aberto, o carro e o cronômetro param.
  // Com um amigo ligado a corrida não para: o carro só freia.
  let menuOpen = false, paused = false;
  let layoutEditor: LayoutEditor | null = null;
  // "Tem certeza?" antes de reiniciar: a corrida fica parada enquanto a pergunta está na tela.
  const restartConfirm = new RestartConfirm(sceneElement, () => refreshPause());
  function askRestart() { restartConfirm.ask(restartRace); }
  function refreshPause() {
    paused = (menuOpen || restartConfirm.isOpen || !!layoutEditor?.open || !!online?.panel.open || qualifyingPanel.open || knockoutPanel.open || flashback.active) && !online?.connected;
    menu.setNote(online?.connected ? 'A corrida continua' : 'Jogo pausado');
  }
  // Flashback: volta até 10 segundos com os adversários, as posições e o cronômetro.
  const flashback: Flashback = new Flashback({
    changed: () => {
      // Quem estava com o dedo no pedal solta; na contagem, o que ele apertar já vale na retomada.
      if (flashback.choosing) { controls.releaseAll(); tyreSmoke.clear(); }
      refreshPause();
    },
    countdown: (left) => { flashbackPanel.count(left); engineAudio.beep(660); },
    committed: () => { lapTimer.markRewound(); rival?.discardSectors(); },
    resumed: () => { controls.start(); engineAudio.beep(1100, 0.35); },
  });
  const flashbackPanel = new FlashbackPanel(sceneElement, flashback);
  /** Só pilotando sozinho contra o jogo: com um amigo, voltaria o tempo dele também. */
  function flashbackAllowed() {
    return vehicle instanceof Gt3Vehicle && !online?.connected && !raceStart.held && !session.finished && !qualifying.active && !knockout.active
      && !careerPanel?.isOpen && !raceSetup.isOpen && (!trial?.active || (!trial.driving && !trialShared));
  }
  /** Tudo o que o flashback precisa devolver, como está neste quadro. */
  function takeMoment(): Moment {
    const bodies = [vehicle, ...(rival?.body ? [rival.body] : []), ...(pack?.bodies ?? [])];
    const parts = [odometer.remember(), lapTimer.remember(), session.remember(), tower.remember(), fastestLap.remember(), ...(tyreSystem ? [tyreSystem.remember()] : []), ...(rival ? [rival.remember()] : []), ...(pack ? [pack.remember()] : [])];
    const recording = recorder.remember();
    return {
      cars: bodies.map((body) => ({ body, memory: body.remember() })),
      restore: () => { for (const restore of parts) restore(); },
      commit: () => { recording(); tower.forgetFuture(); fastestNotice.hide(); tyreMarks.lift(); },
    };
  }
  const menu = new SettingsMenu(sceneElement, (open) => {
    menuOpen = open;
    sceneElement.classList.toggle('is-menu-open', open);
    refreshPause();
    if (open) {
      telemetrySummary.textContent = recorder.getSummary();
      // Controles abre no aparelho que está no comando.
      controlSettings.show(gamepad.active ? 'gamepad' : IS_COMPUTER ? 'keyboard' : 'phone');
    }
    controls.releaseAll();
    if (!open) refreshUpdateNotice();
  }, () => raceStart.inMenu);
  // Volta os volumes do som ao padrão e religa o som do jogo; ligar ou desligar a música e o engenheiro fica como o jogador deixou.
  const restoreSound = document.createElement('button');
  restoreSound.type = 'button';
  restoreSound.className = 'sound-restore';
  restoreSound.textContent = 'RESTAURAR';
  restoreSound.addEventListener('click', () => {
    engineAudio.restoreDefaultVolume();
    engineAudio.music.restoreDefault();
    engineAudio.menuSounds.restoreDefault();
    engineAudio.engineer.restoreDefault();
  });
  menu.add('sound', settingsRow('Som', engineAudio.toggleButton), settingsRow('Volume', engineAudio.volumeControl),
    settingsRow('Música', savedSwitch('racing-lab-music', (on) => engineAudio.music.setOn(on), { initial: true })),
    settingsRow('Volume da música', engineAudio.music.volumeControl),
    settingsRow('Volume dos menus', engineAudio.menuSounds.volumeControl),
    settingsRow('Engenheiro de rádio', savedSwitch('racing-lab-engineer', (on) => engineAudio.engineer.setOn(on), { initial: true, labels: ['LIGADO', 'DESLIGADO'] })),
    settingsRow('Volume do engenheiro', engineAudio.engineer.volumeControl),
    settingsRow('Voz de carro ao lado', savedSwitch('racing-lab-spotter', (on) => engineAudio.engineer.setSpotter(on))),
    settingsRow('Restaurar som padrão', restoreSound),
    engineAudio.music.credit);
  menu.add('view', settingsRow('Câmera', cameraSwitch.menuButton));
  menu.add('view', settingsRow('Radar de carros próximos', savedSwitch('racing-lab-proximity', (on) => proximity.setOn(on), { initial: true, labels: ['LIGADO', 'DESLIGADO'] })));
  if (fullscreenButton) menu.add('view', settingsRow('Tela cheia', fullscreenButton));
  if (!classicCar) menu.add('car', settingsRow('Cor e número', carColour.createPicker()));
  if (assists) {
    menu.add('driving',
      settingsRow('Ajuda de freio', savedSwitch('racing-lab-assist-brake', (on) => { assists.autoBrake = on; })),
      settingsRow('Ajuda de direção', savedSwitch('racing-lab-assist-steering', (on) => { assists.steeringHelp = on; })));
  }
  if (brakingGuide) menu.add('driving', settingsRow('Linha de frenagem', brakingGuide.toggleButton));
  engineAudio.setMenu(true);
  const transition = new ScreenTransition();
  /** Passa de uma tela dos menus para outra. Com amigos ligados a troca é direta: a largada é na mesma hora para todos. */
  function travel(swap: () => void, back = false) {
    if (online?.connected) swap();
    else void transition.run(() => { swap(); lobby?.arrive(back); }, back);
  }
  
  // Feedback de batida: flash vermelho + tremor leve
  const hitFlash = document.createElement('div');
  hitFlash.className = 'hit-flash';
  hitFlash.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:rgba(140,30,30,.06);opacity:0;z-index:40;transition:opacity .08s;';
  document.body.append(hitFlash);
  let hitShake = 0;
  let hitShakeIntensity = 0.03;
  // Menu option for shake (stored in localStorage)
  let shakeEnabled = localStorage.getItem('racing-lab-hit-shake') !== '0';



  const raceStart = new RaceStart(sceneElement, {
    prepare: () => { engineAudio.setMenu(false); raceSetup.close(); resultPanel.close(); lineUp(); },
    start: () => travel(openSetup),
    garage: rival ? () => travel(() => garage.open()) : undefined,
    career: rival ? () => travel(() => openCareer()) : undefined,
    trial: rival ? () => travel(startTrial) : undefined,
    online: rival ? () => openFriends() : undefined,
    go: () => { controls.start(); rival?.go(); pack?.go(); session.go(); },
    openSettings: () => menu.toggle(),
  });
  /** Escolha do carro da corrida rápida. Os outros modos seguem com o carro deles. */
  const garage = new GarageScreen(sceneElement, carColour.createPicker(), () => leaveGarage());
  function leaveGarage() {
    travel(() => {
      online?.wishColour(carColour.of(gt3Choice()), carColour.number);
      garage.close();
      raceStart.row.select(0);
      raceStart.row.measure();
    }, true);
  }
  /** O GT3 dos modos que só têm GT3: o escolhido na garagem, se for um deles. */
  const gt3Choice = (): Gt3Id => (isGt3(garage.chosen) ? garage.chosen : 'gt3');
  /** Abre a configuração da corrida já com o carro escolhido na garagem; com amigos, sempre um GT3. */
  function openSetup() {
    if (rival) {
      const before = carId();
      useCar(online?.connected ? gt3Choice() : garage.chosen);
      if (carId() !== before) lineUp();
    }
    // Trocar de pista recarrega o jogo e derrubaria a sala.
    raceSetup.hide('track', !!online?.connected);
    syncSetup();
    raceSetup.open();
  }
  /** Carro do modo marcado no menu, ou o da tela aberta por cima dele. */
  function lobbyView(): LobbyView {
    const mode = raceStart.row.mode.id;
    const car = garage.isOpen ? garage.looking
      : careerPanel?.isOpen ? carId()
        : mode === 'race' && !online?.connected ? garage.chosen
          : mode === 'career' ? careerProgress.carOf(CATEGORIES.find((category) => category.id === careerProgress.category)!).id : gt3Choice();
    const covered = careerPanel?.isOpen || raceSetup.isOpen || !!online?.panel.open || menuOpen;
    return { place: garage.isOpen ? 'garage' : covered ? 'aside' : 'home', car, mode: raceStart.row.position };
  }
  const raceSetup = new RaceSetup(sceneElement, {
    start: () => travel(startFromSetup),
    back: () => travel(() => raceSetup.close(), true),
  });
  raceSetup.addChoice<TrackId>({
    key: 'track', label: 'Pista', initial: track.id,
    options: Object.values(TRACK_CONFIGS).map(({ id, name }) => [id, name] as const),
    onChange: (id) => { switchTrack(id, 'setup'); },
  });
  const lapChoice = raceSetup.addChoice({
    key: 'laps', label: 'Voltas', initial: '3',
    options: [['1', '1'], ['3', '3'], ['5', '5'], ['10', '10'], ['0', 'Livre']],
  });
  const botsChoice = rival ? raceSetup.addStepper({
    key: 'bots', label: 'Adversários', values: [...Array(PILOT_NAMES.length + 1).keys()],
    text: (n) => (n ? String(n) : 'Nenhum'),
    // Quem tinha desligado o adversário no menu continua sem ele.
    initial: storedRivalOff() ? 0 : 1,
    onChange: () => syncSetup(),
  }) : null;
  if (rival) {
    const difficulty = settingsRow('Dificuldade', rival.difficultyControl);
    difficulty.dataset.key = 'difficulty';
    raceSetup.add(difficulty);
  }
  const qualifyingChoice = rival ? raceSetup.addChoice({
    key: 'qualifying', label: 'Classificação', initial: 'no', options: [['no', 'Não'], ['yes', 'Sim']],
    onChange: () => syncSetup(),
  }) : null;
  /** 0 é o sorteio; além do último vale o último. */
  const gridChoice = rival ? raceSetup.addStepper({
    key: 'grid', label: 'Largar em', values: [...Array(PILOT_NAMES.length + 2).keys()],
    text: (n) => (n ? `${n}º` : 'Aleatória'),
    initial: PILOT_NAMES.length + 1,
    limit: () => botCount() + 1,
  }) : null;
  const rainChoice = classicCar ? null : raceSetup.addChoice({
    key: 'weather', label: 'Clima', initial: 'dry', options: [['dry', 'Seco'], ['rain', 'Chuva'], ['random', 'Aleatório']],
    // O sorteio só aparece na largada.
    onChange: (choice) => setWeather(choice === 'rain'),
  });
  const timeChoice = classicCar ? null : raceSetup.addChoice<TimeOfDay>({
    key: 'time', label: 'Horário', initial: 'afternoon',
    options: [['morning', 'Manhã'], ['afternoon', 'Tarde'], ['night', 'Noite']],
    onChange: (time) => setWeather(wet, time),
  });
  if (rival) raceSetup.add(rival.card);
  setWeather(rainChoice?.() === 'rain', timeChoice?.() ?? 'afternoon');
  function storedRivalOff() {
    try { return localStorage.getItem('racing-lab-rival') === 'off'; } catch { return false; }
  }
  /** Mostra só as linhas que valem para as escolhas de agora. */
  function syncSetup() {
    const friends = !!online?.connected, none = botCount() === 0;
    raceSetup.hide('bots', friends);
    raceSetup.hide('time', friends);
    raceSetup.hide('difficulty', none);
    raceSetup.hide('qualifying', friends || none);
    raceSetup.hide('grid', friends || none || qualifyingChoice?.() === 'yes');
    rival?.card.classList.toggle('is-off', none);
    gridChoice?.refresh();
  }
  const chosenLaps = () => Number(lapChoice());
  const resultPanel = new RaceResultPanel(sceneElement, { again: () => restartRace(), menu: () => travel(quitRace, true) });
  /** LARGAR na tela de configuração. */
  function startFromSetup() {
    raceSetup.close();
    drawRain();
    // Com um amigo não há nada antes do grid: os dois largam juntos.
    if (!online?.connected) raceSetup.beforeStart(requestStart);
    else if (online.waitingHost) online.openPanel();
    else requestStart();
  }
  /** Com um amigo na sala, os dois largam juntos; sem ele, só este aparelho. */
  function requestStart() {
    if (!online?.requestStart('race')) raceStart.begin();
  }
  // Classificação: voltas sozinho antes da corrida; a melhor decide o grid.
  const qualifying = new Qualifying();
  let qualifyingResult: QualifyingResult | null = null;
  const qualifyingPanel = new QualifyingPanel(sceneElement, {
    again: () => refreshPause(),
    race: () => raceFromQualifying(),
  });
  let afterQualifying: () => void = () => {};
  function raceFromQualifying() {
    const result = qualifyingResult;
    endQualifying();
    raceSetup.qualified = result && {
      slot: result.playerSlot, order: result.grid.filter(({ you }) => !you).map(({ name }) => name),
    };
    afterQualifying();
  }
  function endQualifying() {
    qualifying.stop();
    qualifyingPanel.hide();
    endKnockout();
    raceSetup.restart = null;
    refreshPause();
  }
  // Classificação do campeonato: Q1, Q2 e Q3, saindo do box com os rivais na pista.
  const paceNow = () => lapPace(brakingGuide?.line.maxSpeed ?? track.nodes.map(() => 50), track.spacing);
  const knockout = new KnockoutQualifying(paceNow(), TRACK);
  const knockoutPanel = new KnockoutPanel(sceneElement, knockout, track.nodes, (pilot) => teamLivery(pilot, carColour.number), {
    go: () => knockoutGo(),
    finishPart: () => { knockout.finishPart(); knockoutPanel.refresh(); },
    quit: () => travel(quitRace, true),
    setup: () => setupWindow.open(track.id, carId()),
    box: () => { if (!paused) goToBox(); },
  });
  let knockoutUiUpdate = 0;
  /** Na pista, desde a saída do box até a volta a ele. */
  let flying = false;
  /** Leva o carro embalado até a linha e entrega o comando, como na tomada de tempo. */
  const flyingStart = brakingGuide && vehicle instanceof Gt3Vehicle ? new TimeTrial(track, brakingGuide.playerLine, vehicle, {
    countdown: (left) => {
      trialPanel.announce(String(left), 'Prepare-se: o carro vai ser seu');
      engineAudio.beep(660);
    },
    takeOver: () => {
      flyingStart!.stop();
      if (!knockout.playerCrossed()) return goToBox();
      controls.start();
      trialPanel.announce('VALENDO!', 'O carro é seu', 1.6);
      engineAudio.beep(1100, 0.35);
    },
    finished: () => {},
    over: () => {},
  }) : null;
  function startKnockout() {
    knockout.start(PILOT_NAMES, (name) => pack!.qualifying(0).find((lap) => lap.name === name)!.ms * SESSION_PACE, paceNow());
    knockoutPanel.length = track.nodes.length * track.spacing;
    raceStart.roll();
    lineUp();
    knockoutPanel.show(`${TRACK.name} · ${hour === 'night' ? 'Noite' : hour === 'morning' ? 'Manhã' : 'Tarde'} · ${wet ? 'Chuva' : 'Seco'}`);
    boxButton.hidden = false;
    // REINICIAR na pista larga a volta e tenta outra; o relógio não volta.
    raceSetup.restart = () => {
      if (!flying) return;
      leaveTrack();
      leaveBox();
    };
    refreshPause();
  }
  /** Botão laranja do box. */
  function knockoutGo() {
    if (knockout.phase === 'over') {
      knockout.next();
      knockoutPanel.show();
    } else if (knockout.phase === 'done') {
      const { grid } = knockout;
      travel(() => {
        endQualifying();
        raceSetup.qualified = { slot: grid.indexOf(PLAYER), order: grid.filter((name) => name !== PLAYER) };
        raceStart.begin();
      });
    } else if (knockout.canLeave) travel(leaveBox);
  }
  function leaveBox() {
    if (!knockout.waitForGap() || !flyingStart || !pack) {
      knockoutPanel.show();
      return refreshPause();
    }
    flying = true;
    knockoutPanel.drive();
    engineAudio.setMenu(false);
    lineUp();
    flyingStart.start();
    pack.openSession();
    knockout.playerOut(pack);
    trialPanel.announce('VOLTA LANÇADA', 'O carro é seu na linha');
    refreshPause();
  }
  function leaveTrack() {
    flying = false;
    flyingStart?.stop();
    trialPanel.quiet();
    knockout.playerBack();
    pack?.setEnabled(false);
    controls.releaseAll();
    controls.stop();
  }
  /** Pode ser chamada várias vezes: durante a troca de tela, os outros pedidos são ignorados. */
  function goToBox() { if (flying) travel(backToBox, true); }
  function backToBox() {
    if (!flying) return;
    leaveTrack();
    engineAudio.setMenu(true);
    knockoutPanel.show();
    refreshPause();
  }
  function knockoutLap(lapMs: number) {
    if (!flying || !knockout.playerLap) return;
    const place = knockout.playerFinished(lapMs, lapTimer.snapshot().lastSectors.flatMap((split) => split?.ms ?? []));
    trialPanel.announce(formatLapTime(lapMs), `${place}º no ${knockout.name}`, 4);
    // O tempo acabou: não há outra volta.
    if (!knockout.playerLap) goToBox();
  }
  function endKnockout() {
    if (!knockout.active) return;
    if (flying) leaveTrack();
    knockout.stop();
    knockoutPanel.hide();
    boxButton.hidden = true;
  }
  if (rival) {
    raceSetup.beforeStart = (go) => {
      raceSetup.qualified = null;
      // Sem adversário não há com quem disputar o grid.
      const bots = botCount();
      if (qualifyingChoice!() !== 'yes' || !bots) return go();
      afterQualifying = go;
      qualifyingResult = null;
      // O tempo deles depende da chuva, que só mudaria na ida ao grid.
      setWeather(chosenRain(), chosenHour());
      const lapMs = rival.qualifyingLapMs;
      if (bots > 1 && pack) {
        pack.level = rival.level;
        pack.count = bots;
        qualifying.start(pack.qualifying(lapMs));
      } else qualifying.start([{ name: 'Rival', ms: Math.round(lapMs * (1 + (Math.random() * 2 - 1) * 0.008)) }]);
      qualifyingPanel.show();
      // REINICIAR volta ao começo da volta sem perder o tempo já marcado.
      raceSetup.restart = () => { qualifyingPanel.show(); refreshPause(); raceStart.begin(); };
      raceStart.begin();
    };
    raceSetup.quit = endQualifying;
  }
  function restartRace() {
    // No campeonato a chegada já valeu pontos: em vez de repetir, segue para a classificação.
    if (inSeason() && session.finished) return travel(quitRace, true);
    careerNote = null;
    if (raceSetup.restart) raceSetup.restart();
    else requestStart();
  }
  /** Abandona a corrida e volta ao menu de abertura. */
  function quitRace() {
    const from = careerRace?.category, tab = inSeason() ? 'season' : 'events';
    careerRace = null;
    repaintCars();
    raceSetup.quit();
    endTrial();
    resultPanel.close();
    raceSetup.close();
    raceStart.showMenu();
    engineAudio.setMenu(true);
    lineUp();
    statusElement.textContent = 'Pronto para pilotar';
    if (from) openCareer(from, tab);
  }
  /** Põe o jogador e o adversário em outro carro; quem chama leva os dois ao grid em seguida. */
  function useCar(id: CarId) {
    if (!(vehicle instanceof Gt3Vehicle) || vehicle.car.spec.id === id) return;
    vehicle.setCar(CARS[id]);
    brakingGuide?.line.setCar(CARS[id]);
    brakingGuide?.playerLine.setCar(CARS[id]);
    rival?.setCar(CARS[id]);
    engineAudio.setCarEngine(id);
    car.visible = false;
    // O GT3 já nasce no mapa; os outros são feitos quando aparecem.
    carVisual = carVisuals.get(id) ?? (isGt3(id)
      ? new Gt3Car(renderer, atmosphere.reflections, { team: teamOf(id), model: id })
      : new HatchCar(id as HatchId, atmosphere.reflections, teamOf(id)));
    carVisuals.set(id, carVisual);
    car = carVisual.object;
    car.visible = true;
    scene.add(car);
    cockpitCamera.eye = carVisual.eye;
    driveHud.setRedline(CARS[id].spec.engine.redline);
    useRecords();
    carColour.car = id;
    repaintCars();
  }
  // Carreira: categorias, garagem e provas, com o progresso guardado no aparelho.
  const careerProgress = new CareerProgress();
  const setupWindow = new SetupWindow(sceneElement, careerProgress);
  if (lobby) dressShowroom(sceneElement, careerProgress, recordKey(false), lobbyView, raceStart.row);
  if (rival) {
    careerPanel = new CareerPanel(sceneElement, careerProgress, carColour.createPicker(), {
      preview: (id, team) => {
        showingTeam = team;
        useCar(id);
        repaintCars();
        lineUp();
      },
      number: () => carColour.number,
      outline: trackOutline,
      onSelect: pulseShowroomMap,
      race: (category, event) => {
        // Cada prova tem a sua pista: se não é a carregada, o jogo recarrega nela e volta para a mesma tela.
        if (switchTrack(event.track ?? 'interlagos', event.track ? 'career' : 'events')) return;
        travel(() => {
          careerRace = { category, event };
          careerNote = null;
          careerPanel!.close();
          startCareerRace(category, event);
        });
      },
      back: () => travel(() => { careerPanel!.close(); useCar(gt3Choice()); lineUp(); }, true),
    });
  }
  /**
   * Leva a corrida da carreira ao grid. No campeonato, a primeira de cada pista tem
   * classificação e a segunda larga na ordem de chegada da primeira.
   */
  function startCareerRace(category: Category, event: CareerEvent) {
    // No campeonato o carro é o da equipe; nas provas, o da garagem.
    useCar(inSeason() ? teamOfPilot(PLAYER).model : careerProgress.carOf(category).id);
    repaintCars();
    raceSetup.qualified = null;
    raceSetup.restart = null;
    if (event.round === 2) {
      const { rounds } = careerProgress.seasonOf(category), order = rounds[rounds.length - 1];
      if (order) raceSetup.qualified = { slot: order.indexOf(PLAYER), order: order.filter((name) => name !== PLAYER) };
    }
    if (event.round !== 1 || !pack) return raceStart.begin();
    // O tempo deles depende da chuva, que só mudaria na ida ao grid.
    setWeather(event.rain, event.time ?? 'afternoon');
    pack.level = null;
    pack.count = PILOT_NAMES.length;
    pack.step = event.step ?? 0;
    startKnockout();
  }
  /** A corrida em andamento é do campeonato. */
  function inSeason() {
    return !!careerRace?.category.championship?.races.some(({ id }) => id === careerRace!.event.id);
  }
  /** A sala de amigos ainda é só em Interlagos: em outra pista, o jogo recarrega nela antes. */
  function openFriends() {
    const open = () => { if (!switchTrack('interlagos', 'friends')) online?.openPanel(); };
    if (raceStart.inMenu || track.id === 'interlagos') open();
    else restartConfirm.ask(open, 'Com amigos a pista é Interlagos. A corrida de agora termina.');
  }
  function openCareer(category: Category | null = null, tab?: 'events' | 'season') {
    // A carreira é de um jogador só; com amigos ligados, primeiro é preciso sair da sala.
    if (online?.connected) return online.openPanel();
    // O jogo já fica na pista do que vem a seguir: a próxima corrida do campeonato, ou Interlagos nas provas.
    const championship = CATEGORIES.find((other) => other.championship)!;
    const next = tab === 'events' ? 'interlagos' : careerProgress.nextRace(championship)?.track;
    if (next && switchTrack(next, tab === 'events' ? 'events' : 'career')) return;
    careerPanel!.open(category, tab);
    // Atualiza os botões de cor que acabaram de entrar na tela.
    repaintCars();
  }
  /** Sai da carreira para outro modo, que corre sempre de GT3. */
  function leaveCareer() {
    careerRace = null;
    repaintCars();
    careerPanel?.close();
    useCar(gt3Choice());
  }
  /** O que a prova da carreira rendeu, para a tela de resultado. */
  let careerNote: string | null = null;
  function careerResult() {
    if (!careerRace) return null;
    if (inSeason()) return seasonResult(careerRace.category, careerRace.event);
    if (careerNote !== null) return careerNote;
    const { category, event } = careerRace, result = session.summary!;
    const opened = careerProgress.finish(category, event, result);
    const last = event === category.events[category.events.length - 1];
    careerNote = opened ? `Prova aberta: ${opened.name}`
      : (result.position ?? Infinity) > category.unlock ? unlockHint(category)
        : last ? `Você completou as provas de ${category.name}!` : 'Prova concluída.';
    return careerNote;
  }
  /** Refeito a cada chegada: quem ainda está na pista pode trocar de lugar atrás do jogador. */
  function seasonResult(category: Category, race: CareerEvent) {
    const { position, others } = session.summary!, order = others.map(({ name }) => name);
    order.splice(position! - 1, 0, PLAYER);
    careerProgress.finishRace(category, race, order);
    if (tyreSystem && pack) careerProgress.keepTyres(category, race, wet, { ...pack.tyreLives, [PLAYER]: tyreSystem.lives });
    const place = careerProgress.standings(category).findIndex(({ name }) => name === PLAYER) + 1, earned = pointsFor(category.championship!.races.findIndex(({ id }) => id === race.id), position! - 1);
    const points = earned ? `+${earned} ${earned === 1 ? 'ponto' : 'pontos'}` : 'Sem pontos';
    if (careerProgress.isChampion(category)) return `${points}. Você é o campeão!`;
    return `${points} · ${place}º no campeonato`;
  }
  /** Chamada de novo quando mais alguém chega. */
  function showResult() {
    online?.finish(session.timeMs);
    resultPanel.show(session.summary!, careerResult(), inSeason() ? 'CLASSIFICAÇÃO' : undefined);
    controls.releaseAll();
    controls.stop();
  }
  /** Para a tela da tomada: os amigos que estão nela ou já terminaram. */
  function trialRivals() {
    return (online?.rivals ?? []).filter(({ meters, finishMs }) => meters !== null || finishMs !== null)
      .map(({ name, finishMs }) => ({ name, timeMs: finishMs }));
  }
  function bestFriendMs() {
    const times = trialRivals().flatMap(({ timeMs }) => timeMs ?? []);
    return times.length ? Math.min(...times) : null;
  }
  // Tomada de tempo: uma volta lançada, sozinho ou com os amigos como fantasmas.
  const trialHistory = new TrialHistory();
  const trialPanel = new TimeTrialPanel(sceneElement, trialHistory);
  raceStart.add(trialPanel.card);
  /** Volta desta tomada, já terminada. */
  let trialLapMs: number | null = null;
  /** Um amigo largou junto nesta tomada. */
  let trialShared = false;
  const trial = brakingGuide && vehicle instanceof Gt3Vehicle ? new TimeTrial(track, brakingGuide.line, vehicle, {
    countdown: (left) => {
      trialPanel.announce(String(left), 'Prepare-se: o carro vai ser seu');
      engineAudio.beep(660);
    },
    takeOver: () => {
      controls.start();
      trialPanel.announce('VALENDO!', 'O carro é seu', 1.6);
      engineAudio.beep(1100, 0.35);
    },
    finished: (lapMs) => {
      trialLapMs = lapMs;
      const rewound = lapTimer.lastLapRewound;
      const before = rewound ? null : trialHistory.add(lapMs, wet);
      trialPanel.announce(formatLapTime(lapMs), rewound ? 'Volta com flashback: não vale recorde' : before === null ? 'Sua primeira marca'
        : lapMs < before ? `Novo recorde! ${seconds(before - lapMs)} s mais rápido` : `${seconds(lapMs - before)} s acima do seu melhor`);
      if (trialShared) online?.finish(lapMs);
      const friendMs = trialShared ? bestFriendMs() : null;
      if (friendMs) trialHistory.setFriend(friendMs);
      trialPanel.refresh();
      controls.releaseAll();
      controls.stop();
    },
    over: () => {
      if (!trialShared) return quitRace();
      trialPanel.quiet();
      resultPanel.showTrial(trialLapMs!, trialRivals());
    },
  }) : null;
  /** Botão do menu e REINICIAR durante a tomada. Com um amigo ligado, os dois saem juntos. */
  function startTrial() {
    drawRain();
    if (!online?.connected) beginTrial(null);
    else if (online.waitingHost) online.openPanel();
    else online.requestStart('trial');
  }
  function beginTrial(agreed: StartSignal | null) {
    endQualifying();
    raceSetup.close();
    resultPanel.close();
    raceSetup.restart = startTrial;
    useCar(gt3Choice());
    trialLapMs = null;
    trialShared = agreed !== null;
    trial!.start(agreed?.at);
    raceStart.roll();
    lineUp();
    trialPanel.announce('VOLTA LANÇADA', 'O carro vem sozinho e é seu quando cruzar a linha de largada');
  }
  function endTrial() {
    if (!trial?.active) return;
    trial.stop();
    trialPanel.quiet();
    raceSetup.restart = null;
  }
  const online: OnlineRace | null = rival && vehicle instanceof Gt3Vehicle ? new OnlineRace({
    parent: sceneElement, track, scene, player: vehicle, grid: rival.onlineGrid, carColour,
    createVisual: (colour, model) => createRivalCar(renderer, atmosphere.reflections, CAR_COLOURS[colour].team, model),
    repaint: () => repaintCars(),
    begin: (agreed) => {
      layoutEditor?.close();
      if (menuOpen) menu.toggle();
      endQualifying();
      leaveCareer();
      signal = agreed;
      if (agreed.mode === 'trial') return beginTrial(agreed);
      endTrial();
      raceStart.begin(agreed);
    },
    friendFinished: () => {
      const friendMs = bestFriendMs();
      if (!trialShared || trialLapMs === null || friendMs === null) return;
      trialHistory.setFriend(friendMs);
      trialPanel.refresh();
      if (trial?.active && resultPanel.isOpen) resultPanel.showTrial(trialLapMs, trialRivals());
    },
    laps: chosenLaps,
    wet: chosenRain,
    configure: () => openSetup(),
    prepare: () => { engineAudio.setMenu(false); lineUp(); },
    // O amigo toma o lugar do adversário do jogo.
    presence: (connected) => {
      if (connected) {
        flashback.forget();
        const inCareer = careerRace !== null || careerPanel?.isOpen;
        leaveCareer();
        rival.setEnabled(false);
        pack?.setEnabled(false);
        if (inCareer) quitRace();
        // Quem andava sozinho volta ao menu; em uma tomada com o amigo, a ligação só caiu e voltou.
        if (trial?.active && !trialShared) quitRace();
        else if (!trial?.active) endQualifying();
      }
      refreshPause();
    },
    panelToggled: () => { controls.releaseAll(); refreshPause(); },
  }) : null;
  onlineReady = true;
  /** Cor do carro deste jogador: na sala, a que coube a ele; fora dela, a que escolheu. */
  function ownColour(id: CarId = carColour.car) {
    return (onlineReady ? online?.colour : undefined) ?? carColour.of(id) ?? 'laranja';
  }
  function teamOf(id: CarId) {
    // No campeonato o carro do jogador leva as cores da equipe dele, com o número escolhido.
    if (inSeason() || (showingTeam && careerPanel?.isOpen)) return teamLivery(PLAYER, carColour.number);
    return teamFor(ownColour(id), carColour.number);
  }
  /** Carro e pintura de um piloto do campeonato. */
  function seasonCar(pilot: string) {
    const { model: car, power } = teamOfPilot(pilot);
    return { team: teamLivery(pilot, carColour.number), car, power };
  }
  /** Os botões de cor e o painel da corrida passam a valer para este carro. */
  function paintFor(id: CarId) {
    if (carColour.car === id) return;
    carColour.car = id;
    repaintCars();
  }
  /** O adversário do jogo é azul, a menos que o jogador seja. */
  function rivalTeam() {
    return CAR_COLOURS[ownColour() === 'azul' ? 'laranja' : 'azul'].team;
  }
  function repaintCars() {
    for (const [id, visual] of carVisuals) visual.repaint(teamOf(id));
    rival?.repaint(rivalTeam());
    lobby?.repaint();
    carColour.show(ownColour(), online?.takenColours ?? []);
  }
  carColour.onChange = () => {
    online?.wishColour(carColour.of(gt3Choice()), carColour.number);
    repaintCars();
  };
  carColour.onChange();
  /** Os outros carros na pista, do mais perto para o mais longe. */
  function otherCars({ x, z }: { x: number; z: number }) {
    const bot = rival?.read();
    const cars = (online?.read() ?? []).map(({ id, state: other, colour }) => ({ id: `amigo ${id}`, state: other, colour: CAR_COLOURS[colour].team.base }));
    if (bot) cars.push({ id: 'rival', state: bot, colour: rivalTeam().base });
    if (pack) cars.push(...pack.read());
    return cars.map((other) => ({ ...other, distance: Math.hypot(other.state.position.x - x, other.state.position.z - z) }))
      .sort((a, b) => a.distance - b.distance);
  }
  /** Os outros carros com os metros de cada um, para a tabela de tempos. */
  function towerCars(playerMeters: number): TowerCar[] {
    if (online?.connected) {
      const states = new Map(online.read().map((friend) => [friend.id, friend]));
      return online.rivals.flatMap(({ id, name, meters }) => {
        const friend = states.get(id);
        return friend && meters !== null
          ? [{ id, name: name.replace('Carro ', ''), colour: CAR_COLOURS[friend.colour].team.base, meters, speedKmh: friend.state.speedKmh }] : [];
      });
    }
    if (pack?.active) return pack.standings();
    const bot = rival?.read();
    if (!bot) return [];
    // Ligado no meio da volta, ele não tem metros de largada: vale a distância até o jogador.
    return [{ id: 'rival', name: 'Rival', colour: rivalTeam().base, meters: rival!.raceMeters ?? playerMeters + rival!.lead, speedKmh: bot.speedKmh }];
  }
  /** A/✕ ou Start nas telas fora da pista; devolve `false` durante a pilotagem. */
  function advance() {
    if (restartConfirm.isOpen) menuNavigator.press(menuScreen()!);
    else if (flashback.active) flashback.confirm();
    else if (qualifyingPanel.open) raceFromQualifying();
    else if (setupWindow.isOpen) setupWindow.close();
    else if (knockoutPanel.open) knockoutGo();
    else if (resultPanel.isOpen) restartRace();
    else if (careerPanel?.isOpen) careerPanel.confirm();
    else if (raceSetup.isOpen) travel(startFromSetup);
    else if (garage.isOpen) garage.use();
    else if (raceStart.inMenu) raceStart.row.mode.act();
    else return false;
    return true;
  }
  // O controle nos menus: a tela que está por cima é a que recebe os botões.
  const menuNavigator = new MenuNavigator();
  // Sons dos menus: passar, trocar de aba e confirmar; só dentro das telas dos menus.
  engineAudio.menuSounds.listen(() => menuScreen()?.root ?? null);
  const inScene = (selector: string) => sceneElement.querySelector<HTMLElement>(selector)!;
  function menuScreen(): MenuScreen | null {
    if (flashback.active) return null;
    if (restartConfirm.isOpen) return { root: restartConfirm.element, primary: '[data-no]', back: () => restartConfirm.cancel() };
    if (menuOpen) return { root: menu.element, primary: '.menu-primary, .menu-button, .bindings-panel button', back: () => menu.back() };
    if (layoutEditor?.open) return { root: inScene('.layout-editor'), primary: '[data-done]', back: () => layoutEditor!.close() };
    if (online?.panel.open) return { root: online.panel.element, primary: '.start-race, [data-key="1"]', back: () => online.panel.back() };
    if (qualifyingPanel.open) return { root: inScene('.quali-card'), primary: '[data-race]' };
    if (setupWindow.isOpen) return { root: setupWindow.element, primary: '.setup-go', back: () => setupWindow.close() };
    if (knockoutPanel.open) return { root: knockoutPanel.element, primary: '[data-go]' };
    if (resultPanel.isOpen) return { root: inScene('.race-result'), primary: '.setup-go', back: () => inScene('.race-result .setup-back').click() };
    if (careerPanel?.isOpen) return { root: inScene('.career'), primary: '.setup-go', back: () => inScene('.career [data-do="back"]').click() };
    if (raceSetup.isOpen) return { root: inScene('.race-setup:not(.career, .race-result)'), primary: '.setup-go', back: () => inScene('.race-setup:not(.career, .race-result) .setup-back').click() };
    if (garage.isOpen) return { root: garage.element, primary: '.lobby-go', back: () => leaveGarage() };
    if (raceStart.inMenu) return { root: inScene('.start-menu'), primary: '.start-race' };
    return null;
  }
  // Marcha manual: opcional, só no carro GT3 e só com o controle no comando.
  const gearbox = vehicle instanceof Gt3Vehicle ? vehicle : null;
  let manualChosen = false;
  const manualSwitch = gearbox ? savedSwitch('racing-lab-manual-gears', (on) => { manualChosen = on; }) : null;
  const bindings = new Bindings();
  const bindingsPanel = new BindingsPanel(bindings, IS_COMPUTER);
  const gamepad = new GamepadControls(bindings, () => bindingsPanel.waitingButton ? bindingsPanel : null, {
    inMenu: () => flashback.active || menuScreen() !== null,
    confirm: () => {
      const screen = menuScreen();
      if (screen) menuNavigator.press(screen);
      else advance();
    },
    navigate: (direction) => {
      const screen = menuScreen();
      if (!screen) return;
      // Com o botão principal marcado, os lados andam pelos modos ou pelos carros.
      const step = direction === 'left' ? -1 : direction === 'right' ? 1 : 0;
      if (step && screen.root.querySelector('.lobby-go.pad-focus')) {
        engineAudio.menuSounds.move();
        return garage.isOpen ? garage.step(step) : raceStart.row.step(step);
      }
      if (menuNavigator.move(screen, direction)) engineAudio.menuSounds.move();
    },
    scroll: (amount) => {
      const screen = menuScreen();
      if (screen) menuNavigator.scroll(screen, amount * 14);
    },
    shift: (step) => { if (!paused && !raceStart.held) gearbox?.shift(step); },
    tab: (step) => {
      if (menuOpen) {
        if (controlSettings.step(step)) engineAudio.menuSounds.tab();
        return;
      }
      if (!careerPanel?.isOpen || menuScreen()?.root !== inScene('.career') || !careerPanel.stepTab(step)) return;
      menuNavigator.reset();
      engineAudio.menuSounds.tab();
    },
    camera: () => { if (!paused && !menuScreen()) cameraSwitch.toggle(); },
    flashback: () => { if (!paused && !menuScreen() && flashbackAllowed()) flashback.open(); },
    cancel: () => {
      if (flashback.active) return flashback.cancel();
      const screen = menuScreen();
      if (!screen) return;
      screen.back?.();
    },
    reset: () => { if (!menuOpen && !layoutEditor?.open && !raceStart.inMenu && !restartConfirm.isOpen) askRestart(); },
    menu: () => {
      if (restartConfirm.isOpen) restartConfirm.cancel();
      else if (layoutEditor?.open) layoutEditor.close();
      else if (menuOpen || !advance()) menu.toggle();
    },
    // Com o controle no comando, os botões de pilotagem saem da tela.
    activeChanged: (active) => {
      sceneElement.classList.toggle('is-gamepad', active);
      if (!active) menuNavigator.sync(null);
      controls.releaseAll();
      controls.stop();
    },
  });
  const rumble = new Rumble((strong, weak, ms) => gamepad.rumble(strong, weak, ms));
  const rumbleSwitch = savedSwitch('racing-lab-rumble', (on) => {
    gamepad.setRumble(on);
    // Uma amostra, para sentir que ligou.
    if (on) gamepad.rumble(0.6, 0.6, 200);
  }, { initial: true });
  const keyboard = new KeyboardMouseControls(sceneElement, bindings, {
    camera: () => cameraSwitch.toggle(),
    flashback: () => { if (flashbackAllowed() && !flashback.active) flashback.open(); },
    shift: (step) => { if (!raceStart.held) gearbox?.shift(step); },
    menu: () => {
      if (flashback.active) return flashback.cancel();
      if (layoutEditor?.open) return layoutEditor.close();
      if (menuOpen) return menu.back();
      const back = menuScreen()?.back;
      if (back) back();
      else menu.toggle();
    },
    confirm: () => !menuOpen && !layoutEditor?.open && !online?.panel.open && advance(),
    // Na escolha do flashback as setas também valem.
    driving: () => flashback.active || (!paused && !menuScreen()),
    // Com o teclado no comando, os botões de pilotagem saem da tela.
    activeChanged: (active) => {
      sceneElement.classList.toggle('is-keyboard', active);
      controls.releaseAll();
      controls.stop();
    },
  });
  const controlSettings = new ControlSettings(IS_COMPUTER);
  menu.add('controls', controlSettings.element);
  controlSettings.add('phone', settingsRow('Direção', controls.wheelButton), settingsRow('Acelerador', controls.toggleButton), tiltSteering.element);
  controlSettings.add('gamepad', gamepad.element, settingsRow('Vibração', rumbleSwitch), bindingsRow('Botões do controle', 'gamepad'), gamepad.shiftPause.element);
  controlSettings.add('mouse', keyboard.element);
  controlSettings.add('keyboard', bindingsRow('Teclas', 'keyboard'));
  if (manualSwitch) controlSettings.share(['gamepad', 'keyboard'], settingsRow('Marcha manual', manualSwitch));
  /** Linha que abre a tela de trocar botões e teclas. */
  function bindingsRow(label: string, device?: Device) {
    const configure = document.createElement('button');
    configure.type = 'button';
    configure.textContent = 'CONFIGURAR';
    configure.dataset.id = 'bindings';
    configure.addEventListener('click', () => {
      if (device) bindingsPanel.show(device);
      menu.openBindings();
    });
    return settingsRow(label, configure);
  }
  const boxButton = menu.addAction('VOLTAR AO BOX', () => { menu.toggle(); goToBox(); });
  boxButton.hidden = true;
  menu.addAction('REINICIAR', () => { menu.toggle(); askRestart(); });
  if (rival) {
    if (online) {
      menu.addAction('CORRER COM AMIGOS', () => { menu.toggle(); openFriends(); });
    }
    // O carro do adversário é montado já na abertura, para a primeira largada não engasgar.
    rival.setEnabled(botCount() === 1);
  }
  menu.addAction('VOLTAR AO MENU', () => travel(() => { menu.toggle(); quitRace(); }, true));
  menu.summary = () => {
    const { lap, lastLapMs, bestLapMs } = lapTimer.snapshot(), laps = session.totalLaps;
    if (raceStart.inMenu) return [];
    return [
      { label: 'VOLTA', value: laps ? `${Math.min(Math.max(lap, 1), laps)}/${laps}` : String(Math.max(lap, 1)) },
      ...(session.place === null ? [] : [{ label: 'POSIÇÃO', value: `${session.place}º`, accent: true }]),
      { label: 'ÚLTIMA VOLTA', value: formatLapTime(lastLapMs) },
      ...(laps ? [] : [{ label: 'MELHOR VOLTA', value: formatLapTime(bestLapMs) }]),
    ];
  };
  menu.add('graphics', graphics.element, settingsRow('FPS na pista', fpsDisplay.options));
  menu.add('driving', telemetryControls);
  // Depois de tudo que aparece na pista já estar criado.
  layoutEditor = new LayoutEditor(sceneElement, () => { menu.toggle(); });
  const editLayout = document.createElement('button');
  editLayout.type = 'button';
  editLayout.textContent = 'EDITAR';
  editLayout.addEventListener('click', () => {
    menu.toggle();
    layoutEditor!.show();
    refreshPause();
  });
  menu.add('view', settingsRow('Layout da tela', editLayout));
  menu.setBindings(bindingsPanel.element);
  // Fica em Controles, por aparelho, e também ao lado do layout.
  menu.add('view', bindingsRow('Botões e teclas'));
  const metric = (key: string) => diagnosticsPanel.querySelector<HTMLElement>(`[data-m="${key}"]`);
  let frames = 0, last = performance.now(), total = 0, lastFrame = last;
  let currentSpeedKmh = 0;
  let state: ReturnType<typeof vehicle.update> | undefined;
  let pendingCommitId: string | null = null;

  function refreshUpdateNotice() {
    if (!updateNotice || !updateButton) return;
    const canUpdate = pendingCommitId !== null && currentSpeedKmh < 1;
    updateNotice.hidden = !canUpdate;
    if (canUpdate) updateButton.textContent = 'Atualizar agora';
  }

  // Ao abrir ou voltar ao jogo com o carro parado, a versão nova entra sozinha.
  // Só tenta uma vez por versão, para nunca ficar recarregando.
  function applyUpdate(): boolean {
    if (!pendingCommitId || currentSpeedKmh >= 1) return false;
    const target = new URL(window.location.href);
    target.searchParams.set('v', pendingCommitId);
    window.location.replace(target.toString());
    return true;
  }

  function autoUpdate() {
    if (!pendingCommitId || online?.active) return;
    try {
      if (sessionStorage.getItem('racing-lab-auto-update') === pendingCommitId) return;
      if (currentSpeedKmh >= 1) return;
      sessionStorage.setItem('racing-lab-auto-update', pendingCommitId);
    } catch {
      return; // Sem como lembrar a tentativa: fica só o botão.
    }
    applyUpdate();
  }

  async function checkForUpdate(auto = false) {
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
        if (auto) autoUpdate();
      }
    } catch {
      // Offline ou falha temporária: não interromper a pilotagem.
    }
  }

  updateButton?.addEventListener('click', () => { applyUpdate(); });

  // Primeiro a versão nova, depois a sala do convite: os dois precisam da mesma.
  void Promise.race([checkForUpdate(true), new Promise((resolve) => setTimeout(resolve, 3000))])
    .then(() => online?.joinFromLink());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate(true);
  });
  window.setInterval(() => void checkForUpdate(), 5 * 60 * 1000);

  // As setas do teclado também andam pelos modos e pelos carros.
  addEventListener('keydown', (event) => {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!step || menuOpen || !raceStart.inMenu || layoutEditor?.open || careerPanel?.isOpen || raceSetup.isOpen || online?.panel.open) return;
    if (garage.isOpen) garage.step(step);
    else raceStart.row.step(step);
  });
  let garageLoaded = Promise.resolve();
  if (lobby) {
    sceneElement.classList.add('is-lobby-loading');
    // O estado do desenhista muda durante a preparação; os quadros da pista vêm antes e depois, nunca no meio.
    garageLoaded = lobby.load().catch((error: unknown) => console.warn('Lobby indisponível', error))
      .finally(() => sceneElement.classList.remove('is-lobby-loading'));
  }
  // A tela de carregamento só sai com a garagem, a fonte e o carro prontos na tela.
  const fonts = Promise.all(['600', '700', 'italic 700', 'italic 800'].map((face) => document.fonts.load(`${face} 20px "Barlow Condensed"`)));
  void Promise.allSettled([garageLoaded, fonts]).then(() => {
    raceStart.row.measure();
    // Dois quadros: o primeiro monta o carro.
    requestAnimationFrame(() => requestAnimationFrame(finishBoot));
  });

  // Depois de trocar de pista, volta para a tela em que o jogador estava.
  const resume = takeResume();
  if (resume) {
    const mode = { setup: 'race', career: 'career', events: 'career', friends: 'online' }[resume];
    raceStart.row.jump(mode);
    if (resume === 'setup') openSetup();
    else if (resume === 'career') openCareer();
    else if (resume === 'events') openCareer(CATEGORIES.find((category) => category.id === careerProgress.category)!, 'events');
    else openFriends();
  }

  statusElement.textContent = 'Pronto para pilotar';
  document.querySelector('#app')?.classList.add('is-ready');
  renderer.setAnimationLoop(() => {
    budget.begin(performance.now() - lastFrame);
    const delta = Math.min(clock.getDelta(), .1);
    const padInput = gamepad.poll();
    if (gamepad.active) {
      sceneElement.classList.toggle('is-xbox-pad', gamepad.xbox);
      menuNavigator.sync(menuScreen());
    }
    if (flashback.active && gearbox) {
      const tilt = padInput?.steering ?? 0;
      flashback.update(delta, keyboard.sideways || (padInput ? Number(padInput.right) - Number(padInput.left) || (Math.abs(tilt) > 0.2 ? Math.sign(tilt) : 0) : 0));
      state = gearbox.read();
    }
    const running = !paused || !state;
    if (running) raceStart.update(delta);
    // Controle de videogame parado não impede o teclado.
    const keys = !padInput || keyboard.busy ? keyboard.getInput() : undefined;
    let input = keys ?? padInput ?? controls.getInput();
    if (!keys && !padInput) input.steering = tiltSteering.getSteering(delta) ?? input.steering;
    const stopped = raceStart.held || session.finished || (!paused && (menuOpen || !!layoutEditor?.open || raceSetup.isOpen || !!online?.panel.open));
    if (stopped) Object.assign(input, { accelerate: false, reverse: false, brake: true, brakeAmount: 1 });
    if (running && state) brakeReverse.apply(input, state.speedKmh, delta, stopped);
    if (gearbox) gearbox.manualGearbox = manualChosen && (gamepad.active || keyboard.active) && !trial?.driving && !flyingStart?.driving;
    if (state) input.assist = assists?.update(state);
    if (running && state) {
      input = trial?.drive(delta, state) ?? flyingStart?.drive(delta, state) ?? input;
      rival?.watch(delta, state);
    }
    online?.sync();
    if (running) {
      // Com poucos quadros por segundo os rivais demorariam a corrigir o volante e sairiam da pista:
      // o quadro longo é repartido, e eles decidem sempre perto de 60 vezes por segundo.
      const slices = rival?.active || pack?.active ? Math.max(1, Math.ceil(delta * RIVAL_RATE - 0.2)) : 1;
      for (let i = 0; i < slices; i++) {
        if (state) {
          rival?.think(delta / slices, state);
          pack?.think(delta / slices, state, session.finished);
        }
        state = vehicle.update(delta / slices, input);
      }
    }
    state = state!;
    // Só treme quando é o jogador que está guiando.
    const impact = vehicle.takeImpact();
    if (running && !flashback.active && !stopped && !trial?.driving && !flyingStart?.driving) {
      rumble.update(delta, state.speedKmh, state.wheels, impact);
      if (impact.force > 3.5) {
        // Flash muito sutil e opcional
        if (localStorage.getItem('racing-lab-hit-flash') === '1') {
          hitFlash.style.opacity = '1';
          setTimeout(() => { hitFlash.style.opacity = '0'; }, 90);
        }
        if (shakeEnabled) {
          hitShake = 0.12;
          hitShakeIntensity = Math.min(0.06, 0.02 + impact.force * 0.004);
        }

      }
    }
    if (hitShake > 0) {
      hitShake -= delta;
      const s = Math.sin(hitShake * 50) * hitShakeIntensity * (hitShake / 0.12);
      camera.position.x += s;
      camera.position.y += s * 0.6;
    }
    if (running) online?.report(state);
    // Pausado: o motor fica em marcha lenta.
    engineAudio.update(delta, paused ? { ...state, speedKmh: 0, drivetrain: undefined } : state, paused ? { ...input, accelerate: false } : input);
    const others = otherCars(state.position);
    engineAudio.updateRival(running ? others[0]?.state ?? null : null, state);
    visualPosition.set(state.position.x, state.position.y - .72, state.position.z);
    visualQuaternion.set(state.rotation.x, state.rotation.y, state.rotation.z, state.rotation.w);
    car.quaternion.copy(visualQuaternion);
    // O modelo desce no eixo do próprio carro: em rampa ele assenta no chão e, tombado, não some debaixo da pista.
    car.position.set(0, -.72, 0).applyQuaternion(visualQuaternion).add(state.position as THREE.Vector3);
    // Com a ajuda de direção, o volante desenhado acompanha o de verdade.
    const steering = (input.assist?.steering === undefined ? undefined : state.steering) ?? input.steering ?? (Number(input.right) - Number(input.left));
    // No flashback o carro é desenhado entre dois pontos guardados: passar pela linha ali não conta.
    const lapState = flashback.active ? lapTimer.snapshot() : lapTimer.update(state.position, running ? delta : 0);
    const meters = odometer.update(state.position);
    const racers = knockout.active ? [] : online?.connected ? online.rivals : pack?.active ? pack.racers : rival ? [{ id: 0, name: 'Rival', meters: rival.raceMeters }] : [];
    if (running && session.update(delta, {
      lap: lapState.lap, lastLapMs: lapState.lastLapMs, meters,
      others: racers,
      clockMs: online?.clockMs,
    })) {
      showResult();
      // O jogador para logo depois da linha: o pelotão que ainda vem não pode bater nele.
      if (pack?.active) vehicle.setGhost(true);
    }
    if (running) {
      trial?.update(delta, lapState, meters, state.speedKmh);
      flyingStart?.update(delta, lapState, meters, state.speedKmh);
    }
    // O relógio da classificação anda na pista e no box, menos com o jogo pausado.
    if (knockout.active) {
      if (flying && running) knockout.update(delta, meters);
      else if (knockoutPanel.open && !setupWindow.isOpen && !menuOpen && !restartConfirm.isOpen && !document.hidden) {
        for (let left = delta * (knockoutPanel.fast ? BOX_FAST : 1); left > 0; left -= 0.1) knockout.update(Math.min(left, 0.1), null);
      }
      const at = performance.now();
      if (at - knockoutUiUpdate > 200) { knockoutPanel.refresh(); knockoutUiUpdate = at; }
      // Zerou com o jogador a caminho da linha ou parado sem volta aberta.
      if (flying && running && knockout.clock <= 0 && !knockout.playerLap && !flyingStart?.driving) goToBox();
    }
    // Na tomada de tempo o carro chega à linha sozinho: a velocidade não seria do jogador.
    if (flashback.active || trial?.active || flyingStart?.driving || raceStart.inMenu || careerPanel?.isOpen || raceSetup.isOpen || session.finished) {
      speedTrap.reset();
      speedTrapPanel.hide();
    } else if (running) {
      speedTrapPanel.tick(delta);
      const reading = speedTrap.update(meters, state.speedKmh, !lapTimer.isRewound);
      if (reading) {
        const close = reading.record !== null && Math.abs(reading.speed - reading.record) <= 5;
        if (reading.beaten || close) speedTrapPanel.show(reading);
      }
    }
    // Pneus e freios do campeonato: só contam com o jogador correndo, da largada à chegada.
    const tyresOn = !!tyreSystem && inSeason() && !raceStart.inMenu && !careerPanel?.isOpen && !session.finished;
    tyrePanel.setVisible(tyresOn);
    if (tyresOn) {
      if (running && !flashback.active && !raceStart.held) tyreSystem!.update(delta, gearbox!, state);
      tyrePanel.update(delta, tyreSystem!);
    }
    // Na classificação e na tomada de tempo a tela própria já diz o tempo.
    if (session.finished || qualifying.active || knockout.active || trial?.active || raceStart.inMenu || careerPanel?.isOpen || raceSetup.isOpen) {
      fastestNotice.hide();
      finalLap.hide();
    } else if (running && !flashback.active && !raceStart.held) {
      fastestNotice.tick(delta);
      finalLap.tick(delta);
      const others = racers.filter(({ meters: ran }) => ran !== null);
      const fastest = fastestLap.update({
        clockMs: session.timeMs, laps: session.totalLaps, lap: lapState.lap, lastLapMs: lapState.lastLapMs,
        rewound: lapTimer.lastLapRewound, bestLapMs: lapState.bestLapMs, others,
      });
      if (fastest) fastestNotice.show(fastest, others.length === 0);
    }
    if (running && !raceStart.held) tower.tick(delta);
    const nearby = nearbyCars(state, others.map(({ state: other }) => other));
    // O engenheiro de rádio fica calado na classificação, na tomada de tempo, nos menus e com o jogo parado.
    if (!running || flashback.active || qualifying.active || knockout.active || trial?.active || raceStart.inMenu || careerPanel?.isOpen || raceSetup.isOpen) {
      engineAudio.engineer.silence();
    } else if (!raceStart.held) {
      engineAudio.engineer.update(delta, {
        lap: lapState.lap, laps: session.totalLaps, lastLapMs: lapState.lastLapMs, rewound: lapTimer.lastLapRewound,
        meters, trackLength: track.nodes.length * track.spacing, place: session.place, ahead: tower.ahead, behind: tower.behind,
        speedKmh: state.speedKmh, braking: input.brake || (input.assist?.brake ?? 0) > 0.1, finished: session.finished,
        tyreLife: tyresOn ? tyreSystem!.worstLife : null,
      });
      if (!session.finished) engineAudio.engineer.spot(delta, state.speedKmh, nearby);
    }
    const canRewind = flashbackAllowed();
    if (running && canRewind) flashback.record(delta, takeMoment);
    flashbackPanel.update(canRewind);
    // Retrovisor e vista: do controle ou do dedo na tela.
    const lookBack = gamepad.lookBack || controls.lookBack || keyboard.lookBack;
    const look = keyboard.look ?? controls.look ?? gamepad.look;
    const rearView = lookBack || stickLooksBack(look);
    // Olhando para trás os lados se invertem na tela; nos menus e depois da chegada não há o que avisar.
    if (!running || rearView || flashback.active || session.finished || raceStart.inMenu || careerPanel?.isOpen || raceSetup.isOpen) proximity.hide();
    else proximity.update(nearby);
    carVisual.update(running ? delta : 0, {
      speedKmh: state.speedKmh,
      steering,
      braking: input.brake || (input.assist?.brake ?? 0) > 0.1,
      wheelTravel: state.wheelTravel,
      // No retrovisor o carro é visto por fora, sem o interior.
      cockpit: cameraSwitch.inside && !rearView && !careerPanel?.isOpen && !raceStart.inMenu
        ? { rpm: state.drivetrain?.rpm, gear: state.drivetrain?.gear, redline: CARS[carId()].spec.engine.redline, lapMs: lapState.elapsedMs }
        : undefined,
    });
    if (running && state.wheels) {
      tyreMarks.update(state.wheels);
      if (wet) {
        tyreSmoke.spray(delta, vehicle, state);
        for (const other of others.slice(0, SPRAY_CARS)) if (other.distance < SPRAY_SEEN) tyreSmoke.spray(delta, other.id, other.state);
      }
      tyreSmoke.update(delta, state.wheels);
    }
    atmosphere.follow(visualPosition, visualQuaternion);
    headlights.follow(visualPosition, visualQuaternion);
    brakingGuide?.update(state.position, state.speedKmh);
    currentSpeedKmh = Math.abs(state.speedKmh);
    driveHud.setInside(cameraSwitch.inside);
    driveHud.update(state.speedKmh, state.drivetrain, meters, { point: state.position, colour: CAR_COLOURS[ownColour()].team.base }, others.map(({ state: other, colour }) => ({ point: other.position, colour })));
    const lapNow = performance.now();
    if (lapNow - lastLapUiUpdate >= 100) {
      rival?.showNotice();
      const field = towerCars(meters);
      if (session.finished || qualifying.active || knockout.active || careerPanel?.isOpen || raceSetup.isOpen || raceStart.inMenu) tower.hide();
      else tower.update({ colour: CAR_COLOURS[ownColour()].team.base, meters, speedKmh: state.speedKmh }, field, !raceStart.held);
      lapPanel.update({ ...lapState, laps: session.totalLaps, position: session.place, field: field.length + 1, totalMs: session.timeMs });
      // Aviso ao entrar na última volta; um flashback para antes dela deixa o aviso voltar a tocar.
      const total = session.totalLaps;
      if (total > 0 && lapState.lap < total) finalLapShown = false;
      else if (total > 0 && running && !session.finished && !finalLapShown) { finalLap.show(); finalLapShown = true; }
      lastLapUiUpdate = lapNow;
    }
    refreshUpdateNotice();

    // No menu de abertura e na garagem, o carro visto de três quartos.
    const showroom = !classicCar && (careerPanel?.isOpen || raceStart.inMenu);
    if (showroom) garageView(delta, camera, car);
    else if (cameraSwitch.inside) cockpitCamera.update(running ? delta : 0, car, state.speedKmh, steering, rearView, look);
    else chaseCamera.update(delta, visualPosition, visualQuaternion, state.speedKmh, lookBack, look);

    fallingRain.update(running ? delta : 0, camera, cameraSwitch.inside && !rearView);
    rival?.render(running ? delta : 0, camera);
    pack?.render(running ? delta : 0, camera);
    // Com o GT3 na tela da carreira, monta o grid aos poucos, para a largada não engasgar.
    // Os carros do grid são montados aos poucos nas telas de antes da largada.
    const gridAhead = careerPanel?.isOpen ? isGt3(carId()) : raceSetup.isOpen && botCount() > 1;
    if (pack && gridAhead && careerFrames++ % 15 === 0) {
      pack.level = careerPanel?.isOpen ? null : rival!.level;
      pack.count = careerPanel?.isOpen ? PILOT_NAMES.length : botCount();
      pack.prepare();
    }
    online?.render(running ? delta : 0, camera, visualPosition);

    const now = performance.now();
    const frameMs = now - lastFrame;
    frames++; total += frameMs; lastFrame = now;
    const inLobby = !!lobby?.ready && raceStart.inMenu && !layoutEditor?.open;
    // A nitidez da pista só se ajusta com ela na tela.
    if (!inLobby && !knockoutPanel.open) resolution.frame(frameMs);
    if (running) recorder.frame({ frameMs, state, input, lap: lapState, steeringMode: keys ? (keys.steering === undefined ? 'teclado' : 'mouse') : padInput ? 'controle' : tiltSteering.active ? 'giroscópio' : input.steering === undefined ? 'toque' : 'volante', assists: assists?.active ?? [], wet });
    if (now - last >= 600) {
      const duration = now - last, size = renderer.getDrawingBufferSize(new THREE.Vector2());
      const fps = String(Math.round(frames * 1000 / duration));
      metric('fps')!.textContent = fps;
      fpsDisplay.setFps(fps);
      metric('frame')!.textContent = `${(total / frames).toFixed(1)} ms`;
      metric('resolution')!.textContent = `${Math.round(size.x)} × ${Math.round(size.y)}`;
      metric('ratio')!.textContent = renderer.getPixelRatio().toFixed(2);
      metric('calls')!.textContent = String(renderer.info.render.calls);
      metric('triangles')!.textContent = renderer.info.render.triangles.toLocaleString('pt-BR');
      metric('budget')!.textContent = `Por quadro: ${budget.summary()}`;
      metric('device')!.textContent = `Tela: ${innerWidth} × ${innerHeight} · ${budget.graphicsCard}`;
      frames = 0; total = 0; last = now;
    }
    renderer.info.reset();
    if (raceStart.inMenu && !classicCar) {
      const view = lobbyView();
      paintFor(view.car);
      raceStart.showCar(view.car === 'gt3' || view.car === 'velkaro' ? `${view.car === 'gt3' ? 'GT3' : 'Velkaro'} #${teamOf(view.car).number}` : GARAGE_CARS.find(({ id }) => id === view.car)!.name);
      if (inLobby) lobby!.render(delta, view);
    }
    if (lobbyShown && !inLobby) {
      lobby!.leave();
      renderer.setPixelRatio(resolution.pixelRatio);
    }
    lobbyShown = inLobby;
    // No box só a tela de tempos aparece: a pista nem é desenhada.
    if (inLobby || knockoutPanel.open) return budget.end();
    // As posições são calculadas uma vez e servem para todos os desenhos do quadro.
    scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    carVisual.renderMirrors(renderer, scene, graphics.quality.mirrorWidth, economy || graphics.quality.slowMirrors);
    renderer.render(scene, camera);
    scene.matrixWorldAutoUpdate = true;
    budget.end();
  });

  window.addEventListener('pagehide', () => {
    renderer.setAnimationLoop(null);
    controls.dispose();
    gamepad.dispose();
    keyboard.dispose();
    tiltSteering.dispose();
    engineAudio.dispose();
    vehicle.dispose();
    lobby?.dispose();
    rival?.dispose();
    pack?.dispose();
    online?.dispose();
    for (const visual of carVisuals.values()) visual.dispose();
    tyreMarks.dispose();
    tyreSmoke.dispose();
    fallingRain.dispose();
    brakingGuide?.dispose();
    headlights.dispose();
    atmosphere.dispose();
    resizeObserver.disconnect();
    renderer.dispose();
  }, { once: true });
}

// No celular, fora do app instalado, o jogo nem começa.
if (!showInstallGate()) {
  startGame().catch((error: unknown) => {
    console.error(error);
    finishBoot();
    statusElement.textContent = 'Falha ao iniciar a física. Atualize a página.';
    document.querySelector('#app')?.classList.remove('is-ready');
    statusElement.parentElement?.classList.add('error');
  });
}
