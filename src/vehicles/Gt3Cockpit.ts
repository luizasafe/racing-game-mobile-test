import * as THREE from 'three';
import { interpolateTable, type SectionPoint } from './bodyLoft';
import { box, CABIN, CABIN_SHIFT, merge, range, tint } from './carShape';
import { CockpitDisplay, type CockpitReadout } from './cockpitDisplay';
import { TEAM } from './gt3Livery';

export type { CockpitReadout } from './cockpitDisplay';

/** Olhos do piloto, no lado esquerdo do carro. */
export const DRIVER_EYE = { x: -0.34, y: 1.085, z: 0.27 + CABIN_SHIFT };

// Daqui para baixo, z conta a partir do recuo da cabine.
const WHEEL_CENTRE = new THREE.Vector3(-0.34, 0.825, -0.17);
const WHEEL_TILT = -0.38;
/** Giro do volante com o comando no fim do curso, parado e a 250 km/h. */
const WHEEL_LOCK = { slow: 1.0, fast: 0.6 };
const GRIP = { x: 0.15, y: 0.005 };

const COLOUR = { panel: 0x15171b, trim: 0x23262c, cage: 0x5a6068, suede: 0x101114, glove: 0x1b1d22, sleeve: 0xb9391a };

/** Metade da largura interna da cabine em z. */
const cabinWidth = (z: number) => interpolateTable(CABIN, z)[0];

function tube(points: Array<[number, number, number]>, radius: number, segments = 14, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)), closed, 'centripetal');
  return new THREE.TubeGeometry(curve, segments, radius, 8, closed);
}

const mirrored = (points: Array<[number, number, number]>, side: number) =>
  points.map(([x, y, z]): [number, number, number] => [x * side, y, z]);

/** Superfície entre linhas de pontos de mesmo tamanho. */
function sheet(rows: Array<Array<[number, number, number]>>, flip = false) {
  const columns = rows[0].length, index: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < columns - 1; c++) {
    const a = r * columns + c, b = a + 1, d = a + columns, e = d + 1;
    index.push(...(flip ? [a, d, b, b, d, e] : [a, b, d, b, e, d]));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(rows.length * columns * 2), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Painel, portas, gaiola e console: tudo que não se mexe, em uma malha só. */
function fixedParts() {
  const parts: THREE.BufferGeometry[] = [];
  const add = (geometry: THREE.BufferGeometry, colour: THREE.ColorRepresentation) => parts.push(tint(geometry, colour));

  // Painel baixo no meio e com capuz diante do piloto.
  const profile: SectionPoint[] = [[-0.88, 0.84], [-0.74, 0.872], [-0.58, 0.888], [-0.46, 0.888], [-0.425, 0.873], [-0.415, 0.835], [-0.46, 0.72], [-0.5, 0.6]];
  add(sheet(profile.map(([z, y]) => range(-1, 1, 24).map((t): [number, number, number] => {
    const x = t * (cabinWidth(z) - 0.035);
    const hood = Math.exp(-(((x - WHEEL_CENTRE.x) / 0.2) ** 4)) * (y > 0.84 ? 0.022 : 0) * Math.min(1, Math.max(0, (z + 0.8) / 0.25));
    return [x, y + hood, z];
  })), true), COLOUR.panel);

  // Moldura do mostrador.
  add(box(0.25, 0.136, 0.03, WHEEL_CENTRE.x, 0.922, -0.425, -0.16), 0x0a0b0d);

  // Forro das portas, com friso na cor do carro.
  for (const side of [1, -1]) {
    const stations = range(-0.84, 1.2, 14);
    const line = (inset: number, y: number) => stations.map((z): [number, number, number] => [side * (cabinWidth(z) - inset), y + 0.02 * Math.sin(z), z]);
    add(sheet([line(-0.05, 0.89), line(0.02, 0.915), line(0.06, 0.892), line(0.075, 0.8), line(0.085, 0.6)], side > 0), COLOUR.panel);
    add(sheet([line(0.0705, 0.835), line(0.0745, 0.812)], side > 0), TEAM.base);
  }

  // Gaiola de proteção: colunas, travessa e barras das portas.
  for (const side of [1, -1]) {
    add(tube(mirrored([[0.6, 0.86, -0.72], [0.6, 1.0, -0.5], [0.6, 1.12, -0.27], [0.59, 1.18, -0.04], [0.58, 1.195, 0.3], [0.56, 1.16, 0.7]], side), 0.018, 22), COLOUR.cage);
    add(tube(mirrored([[0.68, 0.7, -0.45], [0.69, 0.82, 0.1], [0.67, 0.98, 0.65]], side), 0.017), COLOUR.cage);
    add(tube(mirrored([[0.67, 0.95, -0.35], [0.69, 0.84, 0.05], [0.67, 0.7, 0.6]], side), 0.017), COLOUR.cage);
  }
  add(tube([[-0.59, 1.178, -0.04], [-0.3, 1.222, -0.05], [0.3, 1.222, -0.05], [0.59, 1.178, -0.04]], 0.016), COLOUR.cage);

  for (const side of [1, -1]) add(new THREE.SphereGeometry(0.025, 10, 8).translate(side * 0.59, 1.179, -0.04), COLOUR.cage);

  // Console central: chaves coloridas e botões giratórios.
  const console = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.5, 0, 0)).setPosition(0.08, 0.8, -0.36);
  const onConsole = (geometry: THREE.BufferGeometry, colour: THREE.ColorRepresentation) => add(geometry.applyMatrix4(console), colour);
  onConsole(box(0.3, 0.2, 0.03, 0, 0, 0), COLOUR.trim);
  const caps = [0xd3261b, 0xf0f0f0, 0xffb320, 0x2f8df0, 0x35c25e];
  for (let row = 0; row < 3; row++) for (let i = 0; i < 5; i++) {
    const x = -0.11 + i * 0.055, y = 0.062 - row * 0.056;
    if (row === 2 && i > 0 && i < 4) {
      onConsole(new THREE.CylinderGeometry(0.015, 0.018, 0.022, 12).rotateX(Math.PI / 2).translate(x, y, 0.026), 0x0a0b0d);
      onConsole(box(0.004, 0.014, 0.004, x, y + 0.004, 0.038), 0xf0f0f0);
    } else {
      onConsole(box(0.034, 0.034, 0.008, x, y, 0.018), 0x0a0b0d);
      onConsole(box(0.02, 0.02, 0.012, x, y, 0.022), caps[(i + row * 2) % 5]);
    }
  }
  // Saídas de ar do lado do passageiro.
  for (const x of [0.36, 0.5]) {
    add(new THREE.TorusGeometry(0.036, 0.008, 6, 18).rotateX(-0.25).translate(x, 0.845, -0.41), COLOUR.cage);
    add(new THREE.CircleGeometry(0.034, 18).rotateX(-0.25).translate(x, 0.845, -0.411), 0x040506);
  }

  // Coluna de direção.
  add(new THREE.CylinderGeometry(0.03, 0.04, 0.32, 12).rotateX(Math.PI / 2 + WHEEL_TILT)
    .translate(WHEEL_CENTRE.x, WHEEL_CENTRE.y - 0.066, WHEEL_CENTRE.z - 0.17), COLOUR.trim);

  // Retrovisor interno, preso no alto do para-brisa.
  add(box(0.24, 0.055, 0.02, 0.02, 1.165, -0.17, 0.12), 0x08090b);
  add(box(0.016, 0.06, 0.016, 0.02, 1.2, -0.175), 0x08090b);
  return merge(parts);
}

/** Retrovisor central e externos. */
function mirrorGlass() {
  return merge([
    new THREE.PlaneGeometry(0.226, 0.042).rotateX(0.12).translate(0.02, 1.165, -0.158),
    ...[1, -1].map((side) => new THREE.CircleGeometry(0.088, 20).scale(1, 0.58, 1).rotateY(-side * 0.3).translate(side * 0.975, 0.98, -0.535)),
  ]);
}

/** Pista e horizonte borrados: refletir a cena de verdade custaria um segundo desenho dela. */
function mirrorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 32;
  const c = canvas.getContext('2d')!;
  const fade = c.createLinearGradient(0, 0, 0, 32);
  ([[0, '#7f9cbb'], [0.4, '#b4c4d0'], [0.46, '#66775c'], [0.54, '#5b7a3c'], [1, '#4b6a31']] as const).forEach(([at, colour]) => fade.addColorStop(at, colour));
  c.fillStyle = fade; c.fillRect(0, 0, 64, 32);
  c.fillStyle = '#4a4d52';
  c.beginPath(); c.moveTo(29, 15.5); c.lineTo(35, 15.5); c.lineTo(58, 32); c.lineTo(6, 32); c.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Volante de corrida: punhos laterais, aberto em cima, com botões no miolo. */
function wheelParts() {
  const parts: THREE.BufferGeometry[] = [];
  const add = (geometry: THREE.BufferGeometry, colour: THREE.ColorRepresentation) => parts.push(tint(geometry, colour));
  add(tube([[-0.095, 0.092, 0], [-0.132, 0.086, 0], [-0.152, 0.04, 0], [-0.15, -0.03, 0], [-0.125, -0.082, 0], [-0.06, -0.1, 0],
    [0.06, -0.1, 0], [0.125, -0.082, 0], [0.15, -0.03, 0], [0.152, 0.04, 0], [0.132, 0.086, 0], [0.095, 0.092, 0]], 0.0145, 48), COLOUR.suede);
  const plate = new THREE.Shape();
  plate.moveTo(-0.145, 0.03);
  plate.quadraticCurveTo(-0.09, 0.03, -0.075, 0.062);
  plate.lineTo(0.075, 0.062);
  plate.quadraticCurveTo(0.09, 0.03, 0.145, 0.03);
  plate.lineTo(0.145, -0.012);
  plate.quadraticCurveTo(0.08, -0.03, 0.06, -0.095);
  plate.lineTo(-0.06, -0.095);
  plate.quadraticCurveTo(-0.08, -0.03, -0.145, -0.012);
  add(new THREE.ExtrudeGeometry(plate, { depth: 0.014, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -0.012), COLOUR.trim);
  const buttons: Array<[number, number, number]> = [
    [0.095, 0.022, 0xd3261b], [0.066, 0.04, 0xffb320], [0.075, 0.004, 0x35c25e], [0.045, 0.012, 0xf0f0f0], [0.04, 0.045, 0x2f8df0],
  ];
  buttons.forEach(([x, y, colour], i) => {
    for (const side of [1, -1]) {
      add(new THREE.CylinderGeometry(0.0075, 0.0085, 0.01, 10).rotateX(Math.PI / 2).translate(side * x, y, 0.006), side > 0 ? colour : buttons[(i + 2) % 5][2]);
    }
  });
  for (const x of [-0.034, 0, 0.034]) {
    add(new THREE.CylinderGeometry(0.0125, 0.014, 0.014, 14).rotateX(Math.PI / 2).translate(x, -0.048, 0.009), 0x0a0b0d);
    add(box(0.003, 0.011, 0.003, x, -0.044, 0.017), x ? 0xf0f0f0 : TEAM.accent);
  }
  // Marca de centro e borboletas de marcha.
  add(box(0.05, 0.006, 0.004, 0, 0.056, 0.003), TEAM.accent);
  for (const side of [1, -1]) add(box(0.06, 0.045, 0.004, side * 0.105, 0.052, -0.035, 0, 0, side * 0.2), COLOUR.cage);

  // Luvas fechadas nos punhos; giram junto com o volante.
  for (const side of [1, -1]) {
    const x = side * GRIP.x, glove = (geometry: THREE.BufferGeometry, colour: THREE.ColorRepresentation = COLOUR.glove) => add(geometry, colour);
    glove(new THREE.SphereGeometry(0.036, 12, 9).scale(0.72, 1.12, 0.8).rotateZ(side * -0.1).translate(x + side * 0.018, GRIP.y, 0.018));
    for (let i = 0; i < 4; i++) {
      glove(new THREE.TorusGeometry(0.0235, 0.0095, 6, 10, Math.PI * 1.15).rotateX(Math.PI / 2).rotateY(side > 0 ? -2.0 : 2.0 - Math.PI * 1.15 + Math.PI)
        .translate(x, GRIP.y + 0.03 - i * 0.0195, 0.002), i === 1 ? TEAM.accent : COLOUR.glove);
    }
    glove(new THREE.CapsuleGeometry(0.0105, 0.036, 3, 8).rotateZ(side * 0.75).translate(x - side * 0.022, GRIP.y + 0.034, 0.02));
    glove(new THREE.CylinderGeometry(0.027, 0.03, 0.04, 12).rotateX(Math.PI / 2 - 0.5).rotateY(side * 0.35).translate(x + side * 0.032, GRIP.y - 0.026, 0.045), TEAM.accent);
  }
  return merge(parts);
}

/** Interior do GT3, visto só pela câmera de dentro. */
export class Gt3Cockpit {
  readonly object = new THREE.Group();
  private readonly wheel = new THREE.Group();
  private readonly arms: THREE.InstancedMesh;
  private readonly display = new CockpitDisplay();
  private readonly hand = new THREE.Vector3();
  private readonly elbow = new THREE.Vector3();
  private readonly arm = new THREE.Object3D();

  /** `shell` é a lataria: vista por dentro, vira o forro do teto e das colunas. */
  constructor(shell: THREE.BufferGeometry, envMap: THREE.Texture) {
    const lining = new THREE.MeshStandardMaterial({ color: 0x0e0f12, roughness: 0.95, side: THREE.BackSide });
    const trim = new THREE.MeshStandardMaterial({ envMap, vertexColors: true, roughness: 0.72, metalness: 0.1, envMapIntensity: 0.35, side: THREE.DoubleSide });
    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.Mesh(geometry, material);
      // A própria carroceria sombreia o interior.
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    add(this.object, shell, lining);
    const fittings = new THREE.Group();
    fittings.position.z = CABIN_SHIFT;
    this.object.add(fittings);
    add(fittings, fixedParts(), trim);
    add(fittings, mirrorGlass(), new THREE.MeshBasicMaterial({ map: mirrorTexture() })).receiveShadow = false;
    const screen = new THREE.PlaneGeometry(0.23, 0.23 * 0.55).rotateX(-0.16).translate(WHEEL_CENTRE.x, 0.9245, -0.4085);
    add(fittings, screen, new THREE.MeshBasicMaterial({ map: this.display.texture }));

    const tilt = new THREE.Group();
    tilt.position.copy(WHEEL_CENTRE);
    tilt.rotation.x = WHEEL_TILT;
    tilt.add(this.wheel);
    fittings.add(tilt);
    add(this.wheel, wheelParts(), trim);

    const sleeve = tint(new THREE.CylinderGeometry(0.042, 0.028, 1, 12, 1, true).rotateX(Math.PI / 2), COLOUR.sleeve);
    this.arms = new THREE.InstancedMesh(sleeve, trim, 2);
    this.arms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.arms.receiveShadow = true;
    this.arms.frustumCulled = false;
    fittings.add(this.arms);
    this.object.visible = false;
  }

  update(delta: number, steering: number, speedKmh: number, readout: CockpitReadout) {
    const fast = Math.min(1, Math.abs(speedKmh) / 250);
    this.wheel.rotation.z = -steering * (WHEEL_LOCK.slow + (WHEEL_LOCK.fast - WHEEL_LOCK.slow) * fast);
    this.display.update(delta, speedKmh, readout);

    // Antebraço: liga a luva, que gira, ao cotovelo parado.
    const angle = this.wheel.rotation.z, c = Math.cos(angle), s = Math.sin(angle);
    const tiltC = Math.cos(WHEEL_TILT), tiltS = Math.sin(WHEEL_TILT);
    [1, -1].forEach((side, index) => {
      const x = side * (GRIP.x + 0.038), y = GRIP.y - 0.032, z = 0.058;
      const up = x * s + y * c;
      this.hand.set(x * c - y * s, up * tiltC - z * tiltS, up * tiltS + z * tiltC).add(WHEEL_CENTRE);
      this.elbow.set(WHEEL_CENTRE.x + side * 0.29, 0.66, 0.2);
      this.arm.position.addVectors(this.hand, this.elbow).multiplyScalar(0.5);
      this.arm.scale.set(1, 1, this.hand.distanceTo(this.elbow));
      this.arm.lookAt(this.elbow);
      this.arm.updateMatrix();
      this.arms.setMatrixAt(index, this.arm.matrix);
    });
    this.arms.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.display.dispose();
  }
}
