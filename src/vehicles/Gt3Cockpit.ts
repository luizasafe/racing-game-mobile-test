import * as THREE from 'three';
import { interpolateTable, type SectionPoint } from './bodyLoft';
import { box, CABIN, CABIN_SHIFT, merge, range, tint } from './carShape';
import { CockpitDisplay, type CockpitReadout } from './cockpitDisplay';
import { NOT_IN_MIRRORS } from '../graphics/layers';
import { CockpitMirrors } from './CockpitMirrors';
import { CONSOLE, carbonTexture, consoleSpot, consoleTexture, flockTexture, plaqueTexture } from './cockpitTextures';
import { TEAM, type Team } from './gt3Livery';

export type { CockpitReadout } from './cockpitDisplay';

/** Olhos do piloto, no lado esquerdo do carro. */
export const DRIVER_EYE = { x: -0.34, y: 1.085, z: 0.27 + CABIN_SHIFT };

// Daqui para baixo, z conta a partir do recuo da cabine.
const WHEEL_CENTRE = new THREE.Vector3(-0.34, 0.825, -0.17);
const WHEEL_TILT = -0.38;
/** Giro do volante com o comando no fim do curso, parado e a 250 km/h. */
const WHEEL_LOCK = { slow: 1.0, fast: 0.6 };
const GRIP = { x: 0.15, y: 0.005 };

const COLOUR = { panel: 0x2b2e34, metal: 0x3a3f47, cage: 0x8b929c, suede: 0x24262b, glove: 0x30343b, sleeve: 0x23262d };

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

/** Coordenadas de textura em metros, projetadas pelo lado que cada face olha. */
function wrapUv(geometry: THREE.BufferGeometry, tile: number) {
  const { position, normal } = geometry.attributes, uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / tile, y = position.getY(i) / tile, z = position.getZ(i) / tile;
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i));
    uv.set(nx > ny && nx > nz ? [z, y] : ny > nz ? [x, z] : [x, y], i * 2);
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** Uma malha por acabamento: tecido fosco, metal pintado e carbono. */
interface Finishes { flock: THREE.BufferGeometry; painted: THREE.BufferGeometry; carbon: THREE.BufferGeometry }

function partList() {
  const lists = { flock: [] as THREE.BufferGeometry[], painted: [] as THREE.BufferGeometry[], carbon: [] as THREE.BufferGeometry[] };
  const adder = (list: THREE.BufferGeometry[]) => (geometry: THREE.BufferGeometry, colour: THREE.ColorRepresentation = 0xffffff) => {
    list.push(tint(geometry, colour));
  };
  return {
    flock: adder(lists.flock), painted: adder(lists.painted), carbon: adder(lists.carbon),
    done: (): Finishes => ({
      flock: wrapUv(merge(lists.flock), 0.05), painted: merge(lists.painted), carbon: wrapUv(merge(lists.carbon), 0.02),
    }),
  };
}

/** Ponto do painel: `t` vai de uma porta à outra. */
function dashPoint(t: number, z: number, y: number): [number, number, number] {
  const x = t * (cabinWidth(z) - 0.035);
  const hood = Math.exp(-(((x - WHEEL_CENTRE.x) / 0.2) ** 4)) * (y > 0.84 ? 0.022 : 0) * Math.min(1, Math.max(0, (z + 0.8) / 0.25));
  return [x, y + hood, z];
}

/** Placa do console central, inclinada para o piloto. */
const CONSOLE_POSE = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.5, -0.16, 0)).setPosition(0.09, 0.805, -0.34);

/** Painel, portas, gaiola e console: tudo que não se mexe. */
function fixedParts() {
  const { flock, painted, carbon, done } = partList();
  const acrossDash = range(-1, 1, 30);

  // Tampo do painel em tecido antirreflexo, com costura na borda; frente em carbono.
  const top: SectionPoint[] = [[-0.88, 0.84], [-0.74, 0.872], [-0.58, 0.888], [-0.46, 0.888], [-0.425, 0.878], [-0.41, 0.858]];
  const front: SectionPoint[] = [[-0.412, 0.86], [-0.418, 0.835], [-0.43, 0.77], [-0.455, 0.7], [-0.5, 0.6]];
  flock(sheet(top.map(([z, y]) => acrossDash.map((t) => dashPoint(t, z, y))), true), COLOUR.panel);
  carbon(sheet(front.map(([z, y]) => acrossDash.map((t) => dashPoint(t, z, y))), true));
  for (const t of range(-0.97, 0.97, 74)) {
    const [x, y, z] = dashPoint(t, -0.43, 0.8815);
    if (Math.abs(x - WHEEL_CENTRE.x) > 0.16) painted(box(0.013, 0.0022, 0.0026, x, y, z), TEAM.base);
  }
  // Grelhas do desembaçador, ao pé do para-brisa.
  for (const x of [-0.42, -0.14, 0.14, 0.42]) {
    painted(box(0.2, 0.004, 0.03, x, 0.8745, -0.74, 0.22), 0x050608);
    for (let i = 0; i < 9; i++) painted(box(0.004, 0.006, 0.03, x - 0.08 + i * 0.02, 0.8755, -0.74, 0.22), 0x2b2f36);
  }

  // Capuz e moldura do mostrador, com parafusos.
  const screen = { x: WHEEL_CENTRE.x, y: 0.929, z: -0.42 };
  carbon(box(0.29, 0.166, 0.02, screen.x, screen.y, screen.z - 0.012, -0.16));
  painted(box(0.27, 0.15, 0.008, screen.x, screen.y, screen.z, -0.16), 0x050608);
  flock(box(0.31, 0.012, 0.075, screen.x, screen.y + 0.09, screen.z + 0.012, -0.1), COLOUR.panel);
  for (const sx of [1, -1]) {
    flock(box(0.012, 0.165, 0.06, screen.x + sx * 0.15, screen.y, screen.z + 0.008, -0.16), COLOUR.panel);
    for (const sy of [1, -1]) {
      painted(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 8).rotateX(Math.PI / 2 - 0.16)
        .translate(screen.x + sx * 0.129, screen.y + sy * 0.069, screen.z + 0.005 - sy * 0.011), 0xaab0ba);
    }
  }

  // Portas: carbono, apoio acolchoado, puxador de fita e friso na cor do carro.
  for (const side of [1, -1]) {
    const stations = range(-0.84, 1.2, 14);
    const line = (inset: number, y: number) => stations.map((z): [number, number, number] => [side * (cabinWidth(z) - inset), y + 0.02 * Math.sin(z), z]);
    flock(sheet([line(-0.05, 0.89), line(0.02, 0.915), line(0.06, 0.892), line(0.07, 0.86)], side > 0), COLOUR.panel);
    carbon(sheet([line(0.07, 0.86), line(0.076, 0.8), line(0.085, 0.6)], side > 0));
    painted(sheet([line(0.072, 0.862), line(0.074, 0.852)], side > 0), TEAM.base);
    painted(tube([[-0.3, 0.8], [-0.22, 0.785], [-0.1, 0.785], [-0.02, 0.8]].map(([z, y]): [number, number, number] =>
      [side * (cabinWidth(z) - 0.1 - (y < 0.79 ? 0.016 : 0)), y, z]), 0.009, 14), TEAM.base);
    // Trinco da porta.
    painted(box(0.014, 0.034, 0.075, side * (cabinWidth(-0.42) - 0.088), 0.815, -0.42), COLOUR.metal);
  }

  // Gaiola: colunas, travessas, barras das portas e chapas nos encontros.
  const bar = (points: Array<[number, number, number]>, radius: number, segments = 14) => painted(tube(points, radius, segments), COLOUR.cage);
  for (const side of [1, -1]) {
    bar(mirrored([[0.625, 0.86, -0.74], [0.63, 1.0, -0.52], [0.625, 1.115, -0.28], [0.605, 1.178, -0.04], [0.59, 1.19, 0.3], [0.56, 1.16, 0.7]], side), 0.0165, 26);
    bar(mirrored([[0.68, 0.7, -0.45], [0.69, 0.82, 0.1], [0.67, 0.98, 0.65]], side), 0.0165);
    bar(mirrored([[0.67, 0.95, -0.35], [0.69, 0.84, 0.05], [0.67, 0.7, 0.6]], side), 0.0165);
    painted(new THREE.SphereGeometry(0.024, 12, 8).translate(side * 0.605, 1.178, -0.04), COLOUR.cage);
    // Chapa furada no canto do teto e espuma onde o capacete pode bater.
    painted(box(0.075, 0.075, 0.004, side * 0.575, 1.176, -0.05, 0.1, 0, Math.PI / 4), COLOUR.cage);
    flock(tube(mirrored([[0.6, 1.181, 0.02], [0.59, 1.189, 0.3], [0.565, 1.166, 0.6]], side), 0.03, 12), 0x1d2026);
    // Presilhas do chicote elétrico que sobe pela coluna.
    painted(tube(mirrored([[0.605, 0.87, -0.705], [0.61, 1.0, -0.49], [0.604, 1.108, -0.262], [0.585, 1.165, -0.05]], side), 0.005, 16), 0x0a0b0d);
    for (const [y, z] of [[0.93, -0.625], [1.03, -0.455], [1.1, -0.305]]) painted(box(0.045, 0.014, 0.045, side * 0.625, y, z, 0.6), 0x0a0b0d);
  }
  bar([[-0.6, 1.178, -0.04], [-0.3, 1.222, -0.05], [0.3, 1.222, -0.05], [0.6, 1.178, -0.04]], 0.0155);
  // Barra do painel, à mostra do lado do passageiro.
  bar([[-0.66, 0.775, -0.39], [-0.2, 0.735, -0.4], [0.3, 0.735, -0.395], [0.68, 0.79, -0.385]], 0.015);

  // Console central: as teclas saem da placa desenhada.
  const onConsole = (add: typeof painted, geometry: THREE.BufferGeometry, colour?: THREE.ColorRepresentation) => add(geometry.applyMatrix4(CONSOLE_POSE), colour);
  onConsole(carbon, box(CONSOLE.width + 0.02, CONSOLE.height + 0.02, 0.05, 0, 0, -0.027));
  for (let row = 0; row < CONSOLE.rows; row++) for (let column = 0; column < CONSOLE.columns; column++) {
    const [u, v] = consoleSpot(column, row), x = (u - 0.5) * CONSOLE.width, y = (0.5 - v) * CONSOLE.height;
    if (row === 2) {
      const angle = [0.5, -0.4, 0.9, -0.8, 0.1][column];
      onConsole(painted, new THREE.CylinderGeometry(0.0125, 0.0165, 0.02, 14).rotateX(Math.PI / 2).translate(x, y, 0.01), 0x0d0f12);
      onConsole(painted, box(0.0035, 0.0125, 0.003, 0, 0.006, 0.021).rotateZ(angle).translate(x, y, 0), column === 2 ? TEAM.accent : 0xf0f0f0);
    } else {
      // Moldura em relevo em volta de cada tecla.
      for (const [w, h, dx, dy] of [[0.046, 0.003, 0, 0.0225], [0.046, 0.003, 0, -0.0225], [0.003, 0.046, 0.0225, 0], [0.003, 0.046, -0.0225, 0]]) {
        onConsole(painted, box(w, h, 0.009, x + dx, y + dy, 0.004), 0x23262c);
      }
    }
  }
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    onConsole(painted, new THREE.CylinderGeometry(0.004, 0.004, 0.004, 8).rotateX(Math.PI / 2).translate(sx * 0.158, sy * 0.11, 0.002), 0xaab0ba);
  }

  // Lado do passageiro: duas saídas de ar com aletas e a chave geral.
  for (const x of [0.4, 0.51]) {
    const vent = new THREE.Matrix4().makeRotationX(-0.18).setPosition(x, 0.815, -0.41);
    painted(new THREE.TorusGeometry(0.04, 0.007, 8, 22).applyMatrix4(vent), COLOUR.metal);
    painted(new THREE.CircleGeometry(0.038, 20).translate(0, 0, -0.001).applyMatrix4(vent), 0x040506);
    for (const dy of [-0.021, -0.007, 0.007, 0.021]) painted(box(0.068, 0.003, 0.012, 0, dy, 0.003, 0.5).applyMatrix4(vent), 0x2b2f36);
  }
  painted(new THREE.CylinderGeometry(0.02, 0.022, 0.014, 16).rotateX(Math.PI / 2 - 0.18).translate(0.305, 0.822, -0.405), 0xf2c21a);
  painted(box(0.011, 0.034, 0.018, 0.305, 0.822, -0.392, -0.18, 0, 0.5), 0xd3261b);

  // Coluna de direção e mangueira de ar para o capacete.
  painted(new THREE.CylinderGeometry(0.03, 0.04, 0.32, 12).rotateX(Math.PI / 2 + WHEEL_TILT)
    .translate(WHEEL_CENTRE.x, WHEEL_CENTRE.y - 0.066, WHEEL_CENTRE.z - 0.17), COLOUR.metal);
  const hose = new THREE.CatmullRomCurve3([[-0.6, 0.79, -0.41], [-0.6, 0.77, -0.33], [-0.605, 0.7, -0.2], [-0.6, 0.62, 0.05]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  for (const t of range(0, 1, 26)) {
    const at = hose.getPoint(t), ring = new THREE.Object3D();
    ring.position.copy(at); ring.lookAt(at.clone().add(hose.getTangent(t))); ring.updateMatrix();
    painted(new THREE.TorusGeometry(0.021, 0.0075, 5, 12).applyMatrix4(ring.matrix), 0x2a2d33);
  }
  return done();
}

/** Volante de corrida: punhos laterais, aberto em cima, com placa de carbono e botões. */
function wheelParts() {
  const { flock, painted, carbon, done } = partList();
  flock(tube([[-0.095, 0.092, 0], [-0.132, 0.086, 0], [-0.152, 0.04, 0], [-0.15, -0.03, 0], [-0.125, -0.082, 0], [-0.06, -0.1, 0],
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
  carbon(new THREE.ExtrudeGeometry(plate, { depth: 0.014, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -0.012));
  const disc = (radius: number, depth: number, x: number, y: number, z: number) =>
    new THREE.CylinderGeometry(radius * 0.92, radius, depth, 16).rotateX(Math.PI / 2).translate(x, y, z);
  const buttons: Array<[number, number, number]> = [
    [0.104, 0.017, 0xd3261b], [0.072, 0.043, 0xf0f0f0], [0.078, 0.004, 0x35c25e], [0.05, 0.018, 0xffb320], [0.042, 0.046, 0x2f8df0],
  ];
  buttons.forEach(([x, y, colour], i) => {
    for (const side of [1, -1]) {
      painted(disc(0.0105, 0.006, side * x, y, 0.005), 0xaab0ba);
      painted(disc(0.0078, 0.009, side * x, y, 0.0075), side > 0 ? colour : buttons[(i + 2) % 5][2]);
    }
  });
  // Seletores giratórios, com risco de posição.
  for (const [x, turn] of [[-0.036, 0.5], [0, 0], [0.036, -0.6]]) {
    painted(disc(0.0155, 0.003, x, -0.05, 0.004), 0xaab0ba);
    painted(disc(0.0125, 0.015, x, -0.05, 0.01), x ? 0x0a0b0d : TEAM.base);
    painted(box(0.0026, 0.01, 0.003, 0, 0.005, 0.0185).rotateZ(turn).translate(x, -0.05, 0), 0xf0f0f0);
  }
  // Emblema no centro, parafusos do cubo, marca de centro e borboletas de marcha.
  painted(disc(0.021, 0.006, 0, 0.004, 0.005), 0x0a0b0d);
  painted(box(0.022, 0.0045, 0.003, 0, 0.0085, 0.0085, 0, 0, 0.3), TEAM.base);
  painted(box(0.022, 0.0045, 0.003, 0, 0.0005, 0.0085, 0, 0, 0.3), 0xf0f0f0);
  for (let i = 0; i < 6; i++) painted(disc(0.0028, 0.004, Math.cos(i * 1.047) * 0.028, 0.004 + Math.sin(i * 1.047) * 0.028, 0.005), 0xaab0ba);
  painted(box(0.05, 0.006, 0.004, 0, 0.056, 0.004), TEAM.accent);
  for (const side of [1, -1]) carbon(box(0.062, 0.05, 0.004, side * 0.105, 0.05, -0.035, 0, 0, side * 0.2));

  // Luvas fechadas nos punhos; giram junto com o volante.
  for (const side of [1, -1]) {
    const x = side * GRIP.x;
    flock(new THREE.SphereGeometry(0.036, 16, 12).scale(0.72, 1.12, 0.8).rotateZ(side * -0.1).translate(x + side * 0.018, GRIP.y, 0.018), COLOUR.glove);
    for (let i = 0; i < 4; i++) {
      flock(new THREE.TorusGeometry(0.0235, 0.0095, 8, 14, Math.PI * 1.15).rotateX(Math.PI / 2).rotateY(side > 0 ? -2.0 : 2.0 - Math.PI * 1.15 + Math.PI)
        .translate(x, GRIP.y + 0.03 - i * 0.0195, 0.002), COLOUR.glove);
    }
    flock(new THREE.CapsuleGeometry(0.0105, 0.036, 4, 10).rotateZ(side * 0.75).translate(x - side * 0.022, GRIP.y + 0.034, 0.02), COLOUR.glove);
    const cuff = (radius: number, length: number, slide: number) => new THREE.CylinderGeometry(radius, radius * 1.08, length, 14).translate(0, slide, 0)
      .rotateX(Math.PI / 2 - 0.5).rotateY(side * 0.35).translate(x + side * 0.032, GRIP.y - 0.026, 0.045);
    flock(cuff(0.028, 0.044, 0), COLOUR.glove);
    painted(cuff(0.0292, 0.01, 0.008), TEAM.base);
  }
  return done();
}

/** Interior do GT3, visto só pela câmera de dentro. */
export class Gt3Cockpit {
  readonly mirrors: CockpitMirrors;
  readonly object = new THREE.Group();
  private readonly wheel = new THREE.Group();
  private readonly plaque = new THREE.MeshStandardMaterial({ map: plaqueTexture(), roughness: 0.6 });
  private readonly arms: THREE.InstancedMesh;
  private readonly display = new CockpitDisplay();
  private readonly hand = new THREE.Vector3();
  private readonly elbow = new THREE.Vector3();
  private readonly arm = new THREE.Object3D();

  /** `shell` é a lataria: vista por dentro, vira o forro do teto e das colunas. */
  constructor(shell: THREE.BufferGeometry, envMap: THREE.Texture) {
    const weave = carbonTexture(), flockMap = flockTexture(), side = THREE.DoubleSide;
    const lining = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.95, side: THREE.BackSide });
    const flock = new THREE.MeshStandardMaterial({ envMap, map: flockMap, vertexColors: true, roughness: 0.96, envMapIntensity: 0.55, side });
    const painted = new THREE.MeshStandardMaterial({ envMap, vertexColors: true, roughness: 0.42, metalness: 0.15, envMapIntensity: 0.6, side });
    const carbon = new THREE.MeshStandardMaterial({ envMap, map: weave, vertexColors: true, roughness: 0.3, metalness: 0.1, envMapIntensity: 0.75, side });
    const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.Mesh(geometry, material);
      // A própria carroceria sombreia o interior.
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const addAll = (parent: THREE.Object3D, parts: Finishes) => {
      add(parent, parts.flock, flock); add(parent, parts.painted, painted); add(parent, parts.carbon, carbon);
    };
    add(this.object, shell, lining);
    const fittings = new THREE.Group();
    fittings.position.z = CABIN_SHIFT;
    this.object.add(fittings);
    addAll(fittings, fixedParts());
    const screen = new THREE.PlaneGeometry(0.25, 0.25 * 0.55).rotateX(-0.16).translate(WHEEL_CENTRE.x, 0.9295, -0.4148);
    add(fittings, screen, new THREE.MeshBasicMaterial({ map: this.display.texture }));

    // Teclas do console acesas por trás e placa do time.
    const labels = consoleTexture(weave);
    add(fittings, new THREE.PlaneGeometry(CONSOLE.width, CONSOLE.height).applyMatrix4(CONSOLE_POSE),
      new THREE.MeshStandardMaterial({ map: labels, emissiveMap: labels, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.5 }));
    add(fittings, new THREE.PlaneGeometry(0.19, 0.0356).rotateX(-0.18).translate(0.455, 0.756, -0.426), this.plaque);

    const tilt = new THREE.Group();
    tilt.position.copy(WHEEL_CENTRE);
    tilt.rotation.x = WHEEL_TILT;
    tilt.add(this.wheel);
    fittings.add(tilt);
    addAll(this.wheel, wheelParts());

    this.mirrors = new CockpitMirrors(painted);
    this.object.add(this.mirrors.object);

    const sleeve = wrapUv(tint(new THREE.CylinderGeometry(0.042, 0.028, 1, 14, 1, true).rotateX(Math.PI / 2), COLOUR.sleeve), 0.05);
    this.arms = new THREE.InstancedMesh(sleeve, flock, 2);
    this.arms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.arms.receiveShadow = true;
    this.arms.frustumCulled = false;
    fittings.add(this.arms);
    this.object.visible = false;
    this.object.traverse((part) => part.layers.set(NOT_IN_MIRRORS));
  }

  /** Placa com o número; as peças pintadas ficam por conta do carro. */
  repaint(team: Team) {
    this.plaque.map?.dispose();
    this.plaque.map = plaqueTexture(team);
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
    this.mirrors.dispose();
    this.display.dispose();
  }
}
