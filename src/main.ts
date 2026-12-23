import * as THREE from 'three';
import './style.css';

const mount = document.querySelector<HTMLDivElement>('#scene');
const status = document.querySelector<HTMLSpanElement>('#status');
if (!mount || !status) throw new Error('Elementos principais não encontrados.');
const sceneElement: HTMLDivElement = mount;
const statusElement: HTMLSpanElement = status;

try {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#91a9bc');
  scene.fog = new THREE.Fog('#91a9bc', 75, 170);
  const camera = new THREE.PerspectiveCamera(58, sceneElement.clientWidth / Math.max(sceneElement.clientHeight, 1), 0.1, 220);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(sceneElement.clientWidth, sceneElement.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sceneElement.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xdcecff, 0x526044, 2));
  const sun = new THREE.DirectionalLight(0xfff0d5, 2.8);
  sun.position.set(-30, 50, 25); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -55; sun.shadow.camera.right = 55;
  sun.shadow.camera.top = 55; sun.shadow.camera.bottom = -55;
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ color: 0x526b45, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.12; ground.receiveShadow = true; scene.add(ground);

  // Circuito oval procedural: superfície, zebras, linha central e barreiras.
  const rx = 34, rz = 21, width = 9, count = 160;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= count; i++) {
    const a = i / count * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * rx, 0, Math.sin(a) * rz));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  const vertices: number[] = [], indices: number[] = [];
  for (let i = 0; i <= count; i++) {
    const p = curve.getPointAt(i / count), t = curve.getTangentAt(i / count).normalize();
    const side = new THREE.Vector3(-t.z, 0, t.x);
    const l = p.clone().addScaledVector(side, width / 2), r = p.clone().addScaledVector(side, -width / 2);
    vertices.push(l.x, .02, l.z, r.x, .02, r.z);
    if (i < count) { const n = i * 2; indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  roadGeo.setIndex(indices); roadGeo.computeVertexNormals();
  const road = new THREE.Mesh(roadGeo, new THREE.MeshStandardMaterial({ color: 0x30343a, roughness: .95, side: THREE.DoubleSide }));
  road.receiveShadow = true; scene.add(road);

  const white = new THREE.MeshStandardMaterial({ color: 0xe9e5d9 });
  const red = new THREE.MeshStandardMaterial({ color: 0xc94c3e });
  const dash = new THREE.MeshBasicMaterial({ color: 0xb8b8ad });
  for (const sign of [-1, 1]) for (let i = 0; i < 64; i++) {
    const p = curve.getPointAt(i / 64), t = curve.getTangentAt(i / 64).normalize();
    const side = new THREE.Vector3(-t.z, 0, t.x);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(1.45, .12, .72), i % 2 ? red : white);
    curb.position.copy(p).addScaledVector(side, sign * (width / 2 + .38)); curb.position.y = .08;
    curb.rotation.y = Math.atan2(t.x, t.z); scene.add(curb);
  }
  for (let i = 0; i < 80; i += 2) {
    const p = curve.getPointAt(i / 80), t = curve.getTangentAt(i / 80);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(1.1, .025, .1), dash);
    mark.position.set(p.x, .05, p.z); mark.rotation.y = Math.atan2(t.x, t.z); scene.add(mark);
  }
  const barrierMat = new THREE.MeshStandardMaterial({ color: 0xd7d9d4 });
  for (let i = 0; i < 56; i++) {
    const a = i / 56 * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.BoxGeometry(2.8, .7, .55), barrierMat);
    b.position.set(Math.cos(a) * (rx + 7), .36, Math.sin(a) * (rz + 7));
    b.rotation.y = -a; b.castShadow = true; scene.add(b);
  }

  // Modelo provisório com carroceria, cabine, vidros, rodas e faróis.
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
  for (const x of [-1.02, 1.02]) for (const z of [-1.35, 1.35]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(.43, .43, .28, 20), rubber);
    w.rotation.z = Math.PI / 2; w.position.set(x, .48, z); car.add(w);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .3, 16), metal);
    hub.rotation.z = Math.PI / 2; hub.position.copy(w.position); car.add(hub);
  }
  const head = new THREE.MeshStandardMaterial({ color: 0xfff0bd, emissive: 0xffd77b, emissiveIntensity: .5 });
  for (const x of [-.68, .68]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(.42, .14, .06), head);
    lamp.position.set(x, .82, -2.12); car.add(lamp);
  }
  const start = curve.getPointAt(.25), tangent = curve.getTangentAt(.25);
  car.position.set(start.x, 0, start.z);
  car.rotation.y = Math.atan2(-tangent.x, -tangent.z);
  car.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  scene.add(car);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4632 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x294b35 });
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2, x = Math.cos(a) * 53, z = Math.sin(a) * 39;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.22, .3, 2, 7), trunkMat);
    trunk.position.set(x, 1, z); scene.add(trunk);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), leafMat);
    crown.position.set(x, 2.5, z); crown.scale.y = 1.15; scene.add(crown);
  }

  const offset = new THREE.Vector3(0, 7.5, 12.5), target = new THREE.Vector3(), desired = new THREE.Vector3();
  camera.position.set(car.position.x, offset.y, car.position.z + offset.z);
  camera.lookAt(car.position.x, .8, car.position.z);
  const clock = new THREE.Clock();

  function resize() {
    const w = sceneElement.clientWidth, h = sceneElement.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  new ResizeObserver(resize).observe(sceneElement);
  statusElement.textContent = 'Pista 3D carregada';

  const button = document.createElement('button');
  button.className = 'diagnostics-toggle'; button.type = 'button'; button.textContent = 'FPS';
  button.setAttribute('aria-expanded', 'false');
  const panel = document.createElement('section');
  panel.className = 'diagnostics-panel'; panel.hidden = true; panel.setAttribute('aria-live', 'polite');
  panel.innerHTML = `<div class="diagnostics-heading"><strong>DIAGNÓSTICO</strong><span class="diagnostics-live">AO VIVO</span></div>
    <div class="diagnostics-grid">
    <div><span>FPS</span><strong data-m="fps">—</strong></div><div><span>QUADRO MÉDIO</span><strong data-m="frame">—</strong></div>
    <div><span>RESOLUÇÃO</span><strong data-m="resolution">—</strong></div><div><span>PIXEL RATIO</span><strong data-m="ratio">—</strong></div>
    <div><span>CHAMADAS</span><strong data-m="calls">—</strong></div><div><span>TRIÂNGULOS</span><strong data-m="triangles">—</strong></div></div>
    <p class="diagnostics-note" data-m="device"></p>`;
  sceneElement.append(button, panel);
  button.addEventListener('click', () => {
    panel.hidden = !panel.hidden; button.setAttribute('aria-expanded', String(!panel.hidden));
    button.textContent = panel.hidden ? 'FPS' : 'Fechar diagnóstico';
  });
  const metric = (key: string) => panel.querySelector<HTMLElement>(`[data-m="${key}"]`);
  let frames = 0, last = performance.now(), total = 0, lastFrame = last;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), .05), now = performance.now();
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
    desired.set(car.position.x + offset.x, offset.y, car.position.z + offset.z);
    camera.position.lerp(desired, 1 - Math.exp(-4 * dt));
    target.set(car.position.x, .8, car.position.z - 2.2);
    camera.lookAt(target);
    renderer.render(scene, camera);
  });
} catch (error) {
  console.error(error);
  statusElement.textContent = 'Falha ao iniciar o WebGL. Consulte o console.';
  statusElement.parentElement?.classList.add('error');
}
