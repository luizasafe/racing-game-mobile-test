import * as THREE from 'three';
import { interpolateTable, loft, loftCap, type LoftStation } from './bodyLoft';
import {
  ARCH_RADIUS, AXLE, bodyStation, bodyStations, box, CABIN, cabinStations, GROUND, HUB_Y, merge, tint, TRACK, WHEEL_RADIUS, WHEEL_WIDTH,
} from './carShape';
import { Gt3Cockpit, type CockpitReadout } from './Gt3Cockpit';
import { createLiveryTexture, liveryUv, TEAM, type Team } from './gt3Livery';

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

const MAX_STEER = 0.42;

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
    parts.push(new THREE.CircleGeometry(0.075, 16).translate(side * 0.13, 0.5, 2.196));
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

/** Abre a carroceria por baixo da cabine: de fora não se vê, e por dentro fica livre para o interior. */
function openCabinFloor(geometry: THREE.BufferGeometry) {
  const { position } = geometry.attributes, source = geometry.index!.array, kept: number[] = [];
  for (let i = 0; i < source.length; i += 3) {
    const corners = [source[i], source[i + 1], source[i + 2]];
    const average = (axis: 0 | 1 | 2) => corners.reduce((sum, v) => sum + position.getComponent(v, axis), 0) / 3;
    const x = Math.abs(average(0)), z = average(2);
    const covered = z > -0.86 && z < 1.4 && average(1) > 0.78 && x < interpolateTable(CABIN, z)[0] - 0.05;
    if (!covered) kept.push(...corners);
  }
  geometry.setIndex(kept);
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

const REAR_PANEL_BOTTOM = 0.44;

/** Para-choque traseiro pintado, com uma faixa preta onde ficam as lanternas. */
function rearPanel(rear: LoftStation) {
  const outline = [...rear.side, ...rear.top.slice(1)].filter(([, y]) => y > REAR_PANEL_BOTTOM);
  outline.unshift([outline[0][0], REAR_PANEL_BOTTOM]);
  const points = [...outline, ...outline.slice(0, -1).reverse().map(([x, y]): [number, number] => [-x, y])];
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x * 0.985, REAR_PANEL_BOTTOM + (y - REAR_PANEL_BOTTOM) * 0.98)));
  shape.holes.push(new THREE.Path([[-0.905, 0.615], [0.905, 0.615], [0.885, 0.84], [-0.885, 0.84]].map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1 })
    .translate(0, 0, rear.z - 0.006);
}

function paintedParts(rear: LoftStation, team: Team) {
  const parts: THREE.BufferGeometry[] = [
    box(0.05, 0.07, 0.02, 0.5, 0.3, -2.33), box(0.05, 0.07, 0.02, -0.5, 0.42, 2.2),
  ].map((part) => tint(part, team.accent));
  const paint = (part: THREE.BufferGeometry) => parts.push(tint(part, team.base));
  paint(rearPanel(rear));
  for (const side of [1, -1]) {
    parts.push(tint(box(0.016, 0.03, 0.4, side * 0.93, 1.385, 2.2, -0.05), team.accent));
    paint(new THREE.SphereGeometry(0.1, 14, 10).scale(1, 0.62, 0.72).translate(side * 0.98, 0.98, -0.62));
    // Alargadores sobre as rodas.
    for (const axle of [-AXLE, AXLE]) {
      paint(new THREE.TorusGeometry(ARCH_RADIUS + 0.004, 0.02, 6, 26, Math.PI)
        .rotateY(Math.PI / 2).scale(1.6, 1, 1).translate(side * (axle < 0 ? 0.965 : 0.98), HUB_Y, axle));
    }
  }
  return merge(parts);
}

function wheelGeometries(team: Team) {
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
    metal: merge([...rim.map((part) => tint(part, 0x4a4e54)), tint(nut, team.accent), tint(disc, 0x9a9fa4)]),
  };
}

/** Folga entre a sombra de contato e o asfalto. */
const CONTACT_LIFT = 0.035;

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
  mesh.position.y = GROUND + CONTACT_LIFT;
  return mesh;
}

/** GT3 original do Racing Lab. Somente visual: não interfere na física. */
export class Gt3Car {
  readonly object = new THREE.Group();
  private readonly wheelMeshes: THREE.InstancedMesh[];
  private readonly wheel = new THREE.Object3D();
  private spin = 0;
  private readonly brakeLight: THREE.MeshStandardMaterial;
  /** Só no carro do jogador; os outros são vistos sempre de fora. */
  private readonly cockpit: Gt3Cockpit | null = null;
  private readonly contact = contactShadow();
  private steering = 0;

  constructor(renderer: THREE.WebGLRenderer, envMap: THREE.Texture, { team = TEAM, cockpit = true } = {}) {
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const glossy = { envMap, metalness: 0.25, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.06 };
    const paint = new THREE.MeshPhysicalMaterial({ ...glossy, color: 0xd6d6d6, map: createLiveryTexture(anisotropy, team, cockpit ? 1 : 0.5) });
    const plainPaint = new THREE.MeshPhysicalMaterial({ ...glossy, color: 0xd6d6d6, vertexColors: true });
    const glass = new THREE.MeshStandardMaterial({ envMap, color: 0x0b1016, metalness: 0.85, roughness: 0.07, envMapIntensity: 0.8 });
    const carbon = new THREE.MeshStandardMaterial({ envMap, color: 0x1b1d21, metalness: 0.2, roughness: 0.62, envMapIntensity: 0.9, side: THREE.DoubleSide });
    const black = new THREE.MeshStandardMaterial({ envMap, color: 0x101216, roughness: 0.62, envMapIntensity: 1.1, side: THREE.DoubleSide });
    const rubber = new THREE.MeshStandardMaterial({ envMap, color: 0x121316, roughness: 0.88, envMapIntensity: 0.5 });
    const alloy = new THREE.MeshStandardMaterial({ envMap, vertexColors: true, metalness: 0.85, roughness: 0.32, side: THREE.DoubleSide });
    const lamp = new THREE.MeshStandardMaterial({ envMap, color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 1.6 });
    this.brakeLight = new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff1a10, emissiveIntensity: 0.55 });

    // A carroceria é uma casca aberta: a sombra usa os dois lados, para não ter furos que mudam nas curvas.
    for (const material of [paint, glass]) material.shadowSide = THREE.DoubleSide;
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
        return z < -0.12 || z > 0.78 ? 1 : 0;
      },
    });
    add(carbonParts(), carbon, true);
    add(blackParts(stations[0], stations[stations.length - 1]), black, true);
    add(paintedParts(stations[stations.length - 1], team), plainPaint);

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
    const shell = merge([openCabinFloor(body), extractGroup(cabin, 0)]);
    add(shell, paint, true);
    // De dentro, os vidros não aparecem (só têm face externa) e a chapa ganha forro escuro.
    if (cockpit) {
      this.cockpit = new Gt3Cockpit(shell, envMap);
      this.object.add(this.cockpit.object);
    }
    add(merge([extractGroup(cabin, 1), ...lenses]), glass, true);
    add(merge(lamps), lamp);
    add(merge(tails), this.brakeLight);

    // As quatro rodas saem em uma chamada por material.
    const { tyre, metal } = wheelGeometries(team);
    this.wheelMeshes = [new THREE.InstancedMesh(tyre, rubber, 4), new THREE.InstancedMesh(metal, alloy, 4)];
    this.wheelMeshes[0].castShadow = true;
    for (const mesh of this.wheelMeshes) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.object.add(mesh);
    }
    this.placeWheels();
    this.object.add(this.contact);
  }

  update(deltaSeconds: number, input: CarVisualInput) {
    this.steering += (input.steering * MAX_STEER - this.steering) * (1 - Math.exp(-9 * deltaSeconds));
    this.spin = (this.spin + (input.speedKmh / 3.6 / WHEEL_RADIUS) * deltaSeconds) % (Math.PI * 2);
    this.placeWheels(input.wheelTravel);
    if (this.cockpit) this.cockpit.object.visible = input.cockpit !== undefined;
    if (input.cockpit) this.cockpit?.update(deltaSeconds, this.steering / MAX_STEER, input.speedKmh, input.cockpit);
    this.brakeLight.emissiveIntensity = input.braking ? 3.2 : 0.55;
  }

  /**
   * Deixa a sombra de contato no plano do chão, que passa por baixo das rodas.
   * Presa à carroceria, ela entrava no asfalto quando o carro inclinava na curva.
   */
  private placeContact([frontLeft, frontRight, rearLeft, rearRight]: readonly number[]) {
    const roll = Math.atan((frontRight + rearRight - frontLeft - rearLeft) / (4 * TRACK));
    const pitch = Math.atan((frontLeft + frontRight - rearLeft - rearRight) / (4 * AXLE));
    this.contact.rotation.set(pitch, 0, roll);
    this.contact.position.y = GROUND + CONTACT_LIFT + (frontLeft + frontRight + rearLeft + rearRight) / 4;
  }

  private placeWheels(travel?: readonly number[]) {
    if (travel) this.placeContact(travel);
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
    this.cockpit?.dispose();
  }
}
