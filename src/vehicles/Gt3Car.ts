import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { interpolateTable, loft, loftCap, smoothCurve, type LoftStation, type SectionPoint } from './bodyLoft';
import { createLiveryTexture, createReflections, liveryUv, TEAM } from './gt3Livery';

export interface CarVisualInput {
  speedKmh: number;
  /** De -1 (esquerda) a 1 (direita). */
  steering: number;
  braking: boolean;
  /** Quanto cada roda subiu: dianteiras e depois traseiras, esquerda primeiro. */
  wheelTravel?: readonly number[];
}

const WHEEL_RADIUS = 0.35;
const WHEEL_WIDTH = 0.3;
const AXLE = 1.35;
const TRACK = 0.835;
/** O asfalto fica nesta altura do modelo com a suspensão em repouso. */
const GROUND = 0.037;
const HUB_Y = GROUND + WHEEL_RADIUS;
const ARCH_RADIUS = 0.405;
const MAX_STEER = 0.42;

// z, meia largura, borda inferior, quina, capô a meia largura, capô no eixo.
const BODY = [
  [-2.26, 0.78, 0.2, 0.5, 0.55, 0.56],
  [-2.17, 0.9, 0.17, 0.62, 0.62, 0.62],
  [-1.9, 0.98, 0.15, 0.79, 0.7, 0.68],
  [-1.35, 1.0, 0.15, 0.905, 0.815, 0.765],
  [-0.95, 0.98, 0.14, 0.88, 0.845, 0.835],
  [-0.45, 0.93, 0.13, 0.83, 0.87, 0.89],
  [0.25, 0.925, 0.13, 0.84, 0.885, 0.91],
  [0.85, 0.985, 0.13, 0.92, 0.91, 0.93],
  [1.35, 1.02, 0.15, 0.965, 0.925, 0.93],
  [1.85, 1.0, 0.24, 0.945, 0.93, 0.93],
  [2.18, 0.95, 0.36, 0.905, 0.935, 0.94],
];

// z, meia largura na base, altura da base, altura do teto.
const CABIN = [
  [-1.0, 0.52, 0.76, 0.83],
  [-0.8, 0.7, 0.78, 0.97],
  [-0.5, 0.78, 0.8, 1.13],
  [-0.14, 0.81, 0.82, 1.235],
  [0.25, 0.81, 0.84, 1.255],
  [0.7, 0.77, 0.86, 1.19],
  [1.2, 0.66, 0.87, 1.06],
  [1.62, 0.5, 0.87, 0.94],
];

function range(from: number, to: number, count: number) {
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}

function bodyStation(z: number, archHeight: number): LoftStation {
  const [w, bottom, shoulder, deck, centre] = interpolateTable(BODY, z);
  const h = shoulder - bottom;
  const line = smoothCurve([
    [w * 0.965, bottom], [w, bottom + h * 0.32], [w * 0.985, bottom + h * 0.74],
    [w * 0.9, shoulder], [w * 0.58, deck], [0, centre],
  ], 100);
  // A quina é o ponto de controle 3 de 5; o recorte da roda apara a parte de baixo.
  const side = line.slice(0, 61);
  const cut = side.findIndex(([, y]) => y >= archHeight);
  if (cut > 0) {
    const [a, b] = [side[cut - 1], side[cut]], t = (archHeight - a[1]) / (b[1] - a[1]);
    side.splice(0, cut, [a[0] + (b[0] - a[0]) * t, archHeight]);
  }
  return { z, side, top: line.slice(60) };
}

function bodyStations() {
  const stations: LoftStation[] = [];
  const plain = (from: number, to: number, count: number) =>
    range(from, to, count).forEach((z) => stations.push(bodyStation(z, -1)));
  const arch = (axle: number) => {
    for (let i = 0; i <= 18; i++) {
      const angle = Math.PI * (1 - i / 18), dz = Math.cos(angle) * ARCH_RADIUS;
      stations.push(bodyStation(axle + dz * 0.9995, HUB_Y + Math.sin(angle) * ARCH_RADIUS));
    }
  };
  plain(-2.26, -AXLE - ARCH_RADIUS, 8);
  arch(-AXLE);
  plain(-AXLE + ARCH_RADIUS, AXLE - ARCH_RADIUS, 16);
  arch(AXLE);
  plain(AXLE + ARCH_RADIUS, 2.18, 6);
  return stations;
}

function cabinStations() {
  return range(-1.0, 1.62, 30).map((z): LoftStation => {
    const [w, base, roof] = interpolateTable(CABIN, z);
    const h = roof - base;
    const line = smoothCurve([
      [w, base - 0.06], [w * 0.95, base + h * 0.35], [w * 0.8, base + h * 0.8], [w * 0.5, base + h * 0.985], [0, roof],
    ] as SectionPoint[], 80);
    return { z, side: line.slice(0, 41), top: line.slice(40) };
  });
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.BoxGeometry(w, h, d).applyMatrix4(
    new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));

/** Junta peças do mesmo material em uma malha só, para poupar chamadas de desenho. */
function merge(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)));
  parts.forEach((part) => part.dispose());
  return merged;
}

/** Chapa com contorno livre no plano lateral (z, y) e espessura em x. */
function sidePlate(points: Array<[number, number]>, thickness: number, x: number) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(-z, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
    .rotateY(Math.PI / 2).translate(x - thickness / 2, 0, 0);
}

/** Chapa com contorno livre visto de cima (x, z) e espessura em y. */
function floorPlate(points: Array<[number, number]>, thickness: number, y: number) {
  const outline = [...points, ...points.map(([x, z]): [number, number] => [-x, z]).reverse()];
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  return new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
    .rotateX(-Math.PI / 2).translate(0, y, 0);
}

/** Aerofólio com perfil de asa, ao longo de x. */
function wingBlade(span: number, chord: number, y: number, z: number, angle: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-chord / 2, 0);
  shape.quadraticCurveTo(-chord * 0.2, -chord * 0.13, chord / 2, 0);
  shape.quadraticCurveTo(-chord * 0.1, chord * 0.05, -chord / 2, 0);
  return new THREE.ExtrudeGeometry(shape, { depth: span, bevelEnabled: false, curveSegments: 8 })
    .translate(0, 0, -span / 2).rotateZ(angle).rotateY(-Math.PI / 2).translate(0, y, z);
}

function carbonParts() {
  const parts: THREE.BufferGeometry[] = [];
  // Divisor dianteiro, saias laterais e assoalho.
  parts.push(floorPlate([[0, -2.4], [0.62, -2.38], [0.93, -2.2], [1.0, -1.82], [0, -1.7]], 0.022, 0.1));
  // Grade: moldura e barras sobre a boca escura do para-choque.
  for (const y of [0.29, 0.36, 0.43]) parts.push(box(1.16, 0.014, 0.02, 0, y, -2.262));
  for (const x of [-0.36, 0, 0.36]) parts.push(box(0.018, 0.24, 0.02, x, 0.36, -2.262));
  for (const x of [-0.7, 0.7]) parts.push(box(0.012, 0.14, 0.05, x, 0.17, -2.27));
  parts.push(floorPlate([[0, -2.0], [0.62, -1.9], [0.62, 1.9], [0, 1.9]], 0.02, 0.12));
  parts.push(floorPlate([[0, -0.93], [0.99, -0.93], [1.01, 0.93], [0, 0.93]], 0.022, 0.105));
  for (const side of [1, -1]) {
    // Aletas do para-choque.
    parts.push(box(0.2, 0.012, 0.3, side * 0.96, 0.33, -2.0, -0.28, side * 0.32, side * 0.12));
    parts.push(box(0.17, 0.012, 0.26, side * 0.97, 0.47, -1.96, -0.32, side * 0.3, side * 0.12));
    parts.push(box(0.012, 0.1, 0.3, side * 0.99, 0.16, -2.02, 0, side * 0.12));
    // Entrada de ar atrás da porta.
    parts.push(box(0.03, 0.2, 0.3, side * 0.955, 0.6, 0.79, 0, side * 0.1, 0));
    // Suportes "pescoço de cisne" e placas da asa.
    parts.push(sidePlate([[1.55, 0.86], [1.78, 0.86], [2.0, 1.31], [2.2, 1.375], [2.2, 1.325], [2.06, 1.27], [1.93, 0.86], [1.82, 0.84]], 0.016, side * 0.42));
    parts.push(sidePlate([[1.96, 1.1], [2.36, 1.13], [2.4, 1.38], [2.02, 1.36]], 0.014, side * 0.93));
    parts.push(sidePlate([[1.7, 0.16], [2.36, 0.24], [2.34, 0.44], [1.9, 0.4]], 0.014, side * 0.86));
  }
  parts.push(wingBlade(1.86, 0.34, 1.29, 2.17, 0.12));
  parts.push(wingBlade(1.86, 0.12, 1.36, 2.36, 0.5));
  // Difusor e aletas.
  parts.push(box(1.7, 0.016, 0.62, 0, 0.21, 2.04, -0.24));
  for (const x of [-0.58, -0.3, 0, 0.3, 0.58]) {
    parts.push(sidePlate([[1.8, 0.12], [2.34, 0.18], [2.34, 0.33], [1.8, 0.2]], 0.014, x));
  }
  // Tomada de ar no teto.
  parts.push(box(0.36, 0.09, 0.4, 0, 1.28, 0.16, 0.04));
  return merge(parts);
}

function blackParts(front: LoftStation, rear: LoftStation) {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(loftCap(rear, 1), loftCap(front, -1));
  // Caixas de roda e miolo escuro, para não ver através do carro.
  for (const axle of [-AXLE, AXLE]) for (const side of [1, -1]) {
    parts.push(new THREE.CylinderGeometry(ARCH_RADIUS + 0.004, ARCH_RADIUS + 0.004, 0.3, 20, 1, true, -Math.PI / 2, Math.PI)
      .rotateZ(Math.PI / 2).rotateX(Math.PI).translate(side * 0.83, HUB_Y, axle));
  }
  parts.push(box(1.36, 0.42, 3.7, 0, 0.36, 0));
  parts.push(box(1.7, 0.5, 1.8, 0, 0.42, 0));
  for (const side of [1, -1]) {
    // Hastes dos retrovisores e escapamentos.
    parts.push(box(0.16, 0.02, 0.03, side * 0.88, 0.95, -0.62, 0, 0, side * 0.25));
    parts.push(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 16, 1, true).rotateX(Math.PI / 2).translate(side * 0.13, 0.5, 2.2));
  }
  return merge(parts);
}

/** Altura da carroceria em um ponto visto de cima. */
function surfaceHeight(x: number, z: number) {
  const { side, top } = bodyStation(z, -1);
  const line = [...side.slice(-25), ...top];
  const i = line.findIndex((point) => point[0] <= x);
  return line[Math.max(0, i)][1];
}

/** Peça fina que acompanha a carroceria entre duas linhas (x, z). */
function surfacePatch(inner: Array<[number, number]>, outer: Array<[number, number]>, lift: number, side: number) {
  const positions: number[] = [], index: number[] = [], steps = 4;
  inner.forEach(([ax, az], i) => {
    const [bx, bz] = outer[i];
    for (let k = 0; k <= steps; k++) {
      const x = ax + ((bx - ax) * k) / steps, z = az + ((bz - az) * k) / steps;
      positions.push(side * x, surfaceHeight(x, z) + lift, z);
    }
  });
  const row = steps + 1;
  for (let i = 0; i < inner.length - 1; i++) for (let k = 0; k < steps; k++) {
    const a = i * row + k, quad = [a, a + row, a + 1, a + 1, a + row, a + row + 1];
    index.push(...(side === 1 ? quad : quad.reverse()));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function tint(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  const { r, g, b } = new THREE.Color(color), count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Separa os quadros de um grupo de material em uma geometria própria. */
function extractGroup(geometry: THREE.BufferGeometry, key: number) {
  const group = geometry.groups.find((entry) => entry.materialIndex === key)!;
  const part = geometry.clone();
  part.clearGroups();
  part.setIndex(Array.from(geometry.index!.array).slice(group.start, group.start + group.count));
  return part;
}

function paintedParts() {
  const parts: THREE.BufferGeometry[] = [
    box(0.05, 0.07, 0.02, 0.5, 0.3, -2.33), box(0.05, 0.07, 0.02, -0.5, 0.42, 2.2),
  ].map((part) => tint(part, TEAM.accent));
  const paint = (part: THREE.BufferGeometry) => parts.push(tint(part, TEAM.base));
  for (const side of [1, -1]) {
    parts.push(tint(box(0.016, 0.03, 0.4, side * 0.93, 1.385, 2.2, -0.05), TEAM.accent));
    paint(new THREE.SphereGeometry(0.1, 14, 10).scale(1, 0.62, 0.72).translate(side * 0.98, 0.98, -0.62));
    // Alargadores sobre as rodas.
    for (const axle of [-AXLE, AXLE]) {
      paint(new THREE.TorusGeometry(ARCH_RADIUS + 0.004, 0.02, 6, 26, Math.PI)
        .rotateY(Math.PI / 2).scale(1.6, 1, 1).translate(side * (axle < 0 ? 0.965 : 0.98), HUB_Y, axle));
    }
  }
  return merge(parts);
}

function wheelGeometries() {
  const half = WHEEL_WIDTH / 2, r = WHEEL_RADIUS;
  const lathe = (points: Array<[number, number]>, segments: number) =>
    new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments).rotateZ(-Math.PI / 2);
  // Perfil do pneu: ombro arredondado e banda de rodagem lisa.
  const tyre = lathe([
    [0.245, -half + 0.012], [0.29, -half], [0.328, -half + 0.012], [r, -half + 0.045],
    [r, half - 0.045], [0.328, half - 0.012], [0.29, half], [0.245, half - 0.012],
  ], 36);
  const rim: THREE.BufferGeometry[] = [
    lathe([[0.225, -half + 0.02], [0.215, 0], [0.225, half - 0.03], [0.25, half - 0.012], [0.25, half - 0.004], [0.232, half - 0.004]], 32),
    new THREE.CylinderGeometry(0.05, 0.06, 0.06, 14).rotateZ(-Math.PI / 2).translate(half - 0.06, 0, 0),
  ];
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    rim.push(new THREE.BoxGeometry(0.03, 0.2, 0.026).rotateZ(-0.14).translate(half - 0.045, 0.135, 0).rotateX(angle + 0.07));
    rim.push(new THREE.BoxGeometry(0.03, 0.2, 0.026).rotateZ(-0.14).translate(half - 0.045, 0.135, 0).rotateX(angle - 0.07));
  }
  const nut = new THREE.CylinderGeometry(0.026, 0.032, 0.05, 6).rotateZ(-Math.PI / 2).translate(half - 0.02, 0, 0);
  const disc = new THREE.CylinderGeometry(0.19, 0.19, 0.03, 28).rotateZ(Math.PI / 2).translate(0.02, 0, 0);
  return {
    tyre,
    metal: merge([...rim.map((part) => tint(part, 0x4a4e54)), tint(nut, TEAM.accent), tint(disc, 0x9a9fa4)]),
  };
}

/** Sombra macia de contato, que assenta o carro no asfalto. */
function contactShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 128;
  const c = canvas.getContext('2d')!;
  const image = c.createImageData(64, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
    const dx = Math.max(0, Math.abs(x - 31.5) - 17) / 14, dy = Math.max(0, Math.abs(y - 63.5) - 46) / 17;
    const fade = Math.max(0, 1 - Math.hypot(dx, dy));
    image.data[(y * 64 + x) * 4 + 3] = 190 * fade * fade * (3 - 2 * fade);
  }
  c.putImageData(image, 0, 0);
  const material = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 5.4).rotateX(-Math.PI / 2), material);
  mesh.position.y = GROUND + 0.03;
  return mesh;
}

/** GT3 original do Racing Lab. Somente visual: não interfere na física. */
export class Gt3Car {
  readonly object = new THREE.Group();
  private readonly wheelMeshes: THREE.InstancedMesh[];
  private readonly wheel = new THREE.Object3D();
  private spin = 0;
  private readonly brakeLight: THREE.MeshStandardMaterial;
  private readonly reflections: THREE.WebGLRenderTarget;
  private steering = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    this.reflections = createReflections(renderer);
    const envMap = this.reflections.texture;
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const glossy = { envMap, metalness: 0.25, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.06 };
    const paint = new THREE.MeshPhysicalMaterial({ ...glossy, map: createLiveryTexture(anisotropy) });
    const plainPaint = new THREE.MeshPhysicalMaterial({ ...glossy, vertexColors: true });
    const glass = new THREE.MeshStandardMaterial({ envMap, color: 0x0b1016, metalness: 0.85, roughness: 0.07, envMapIntensity: 0.8 });
    const carbon = new THREE.MeshStandardMaterial({ envMap, color: 0x17191d, metalness: 0.3, roughness: 0.42, envMapIntensity: 0.6, side: THREE.DoubleSide });
    const black = new THREE.MeshStandardMaterial({ envMap, color: 0x08090b, roughness: 0.8, envMapIntensity: 0.4, side: THREE.DoubleSide });
    const rubber = new THREE.MeshStandardMaterial({ envMap, color: 0x121316, roughness: 0.88, envMapIntensity: 0.5 });
    const alloy = new THREE.MeshStandardMaterial({ envMap, vertexColors: true, metalness: 0.85, roughness: 0.32, side: THREE.DoubleSide });
    const lamp = new THREE.MeshStandardMaterial({ envMap, color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 1.6 });
    this.brakeLight = new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff1a10, emissiveIntensity: 0.55 });

    const add = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], castShadow = false) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = castShadow;
      this.object.add(mesh);
      return mesh;
    };

    const stations = bodyStations();
    const body = loft(stations, { sideCount: 9, topCount: 9, uv: liveryUv });
    // Cabine: vidros e teto pintado na mesma superfície.
    const cabin = loft(cabinStations(), {
      sideCount: 6, topCount: 6, uv: liveryUv,
      group: (z, ring) => {
        if (ring < 5) return z > -0.68 && z < 0.72 && !(z > 0.22 && z < 0.3) ? 1 : 0;
        if (ring < 6) return 0;
        return z < -0.2 || z > 0.78 ? 1 : 0;
      },
    });
    add(carbonParts(), carbon, true);
    add(blackParts(stations[0], stations[stations.length - 1]), black);
    add(paintedParts(), plainPaint);

    const lamps: THREE.BufferGeometry[] = [], lenses: THREE.BufferGeometry[] = [], tails: THREE.BufferGeometry[] = [];
    for (const side of [1, -1]) {
      // Lente escura e duas linhas de luz, moldadas no para-lama.
      lenses.push(surfacePatch(
        [[0.6, -2.12], [0.63, -2.02], [0.69, -1.88], [0.77, -1.76]],
        [[0.82, -2.08], [0.86, -1.98], [0.88, -1.86], [0.87, -1.75]], 0.006, side));
      lamps.push(surfacePatch([[0.64, -2.105], [0.665, -2.03]], [[0.8, -2.07], [0.83, -1.995]], 0.012, side));
      lamps.push(surfacePatch([[0.7, -1.95], [0.72, -1.91]], [[0.85, -1.93], [0.855, -1.89]], 0.012, side));
      tails.push(box(0.56, 0.035, 0.03, side * 0.6, 0.8, 2.19));
      tails.push(box(0.035, 0.17, 0.03, side * 0.86, 0.72, 2.19));
    }
    tails.push(box(0.1, 0.05, 0.03, 0, 0.3, 2.35));
    add(merge([body, extractGroup(cabin, 0)]), paint, true);
    add(merge([extractGroup(cabin, 1), ...lenses]), glass, true);
    add(merge(lamps), lamp);
    add(merge(tails), this.brakeLight);

    // As quatro rodas saem em uma chamada por material.
    const { tyre, metal } = wheelGeometries();
    this.wheelMeshes = [new THREE.InstancedMesh(tyre, rubber, 4), new THREE.InstancedMesh(metal, alloy, 4)];
    this.wheelMeshes[0].castShadow = true;
    for (const mesh of this.wheelMeshes) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.object.add(mesh);
    }
    this.placeWheels();
    this.object.add(contactShadow());
  }

  update(deltaSeconds: number, input: CarVisualInput) {
    this.steering += (input.steering * MAX_STEER - this.steering) * (1 - Math.exp(-9 * deltaSeconds));
    this.spin = (this.spin + (input.speedKmh / 3.6 / WHEEL_RADIUS) * deltaSeconds) % (Math.PI * 2);
    this.placeWheels(input.wheelTravel);
    this.brakeLight.emissiveIntensity = input.braking ? 3.2 : 0.55;
  }

  private placeWheels(travel?: readonly number[]) {
    let index = 0;
    for (const z of [-AXLE, AXLE]) for (const side of [-1, 1]) {
      // A roda é modelada para o lado direito; no esquerdo ela gira meia volta.
      const facing = side === 1 ? 0 : Math.PI;
      this.wheel.position.set(side * TRACK, HUB_Y + (travel?.[index] ?? 0), z);
      this.wheel.rotation.set(-this.spin * side, facing - (z < 0 ? this.steering : 0), 0, 'YXZ');
      this.wheel.updateMatrix();
      for (const mesh of this.wheelMeshes) mesh.setMatrixAt(index, this.wheel.matrix);
      index++;
    }
    for (const mesh of this.wheelMeshes) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.reflections.dispose();
  }
}
