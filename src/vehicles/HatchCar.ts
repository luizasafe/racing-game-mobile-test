import * as THREE from 'three';
import type { HatchId } from '../physics/carSpecs';
import { ANISOTROPY } from '../graphics/quality';
import { smoothCurve } from './bodyLoft';
import { box, GROUND, merge, tint } from './carShape';
import type { CarVisual, CarVisualInput } from './CarVisual';
import { CockpitDisplay } from './cockpitDisplay';
import { CONTACT_LIFT, contactShadow, Gt3Car } from './Gt3Car';
import type { Team } from './gt3Livery';
import {
  hatchAccents, hatchBody, hatchBumpers, hatchCabin, HATCHES, hatchHeadlights, hatchPlates, hatchTailLights, hatchTrim, hubHeight,
  type HatchShape,
} from './hatchShape';

const MAX_STEER = 0.5;
const TYRE_WIDTH = 0.19;
const WHEEL_CENTRE = { x: -0.34, y: 0.8, z: -0.24 };

const lathe = (points: [number, number][], segments: number) =>
  new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments).rotateZ(-Math.PI / 2);

/** Roda de rua, com a face externa para +x: pneu fino e raios retos. */
function streetWheel({ wheelRadius: r, style: { wheel: { spokes, width, colour } } }: HatchShape) {
  const half = TYRE_WIDTH / 2, rim = r * 0.7;
  const tyre = lathe([[rim, -half], [r * 0.93, -half - 0.004], [r, -half + 0.025], [r, half - 0.025], [r * 0.93, half + 0.004], [rim, half]], 32);
  const metal = [
    tint(lathe([[rim * 0.97, -half], [rim * 0.92, 0], [rim * 0.95, half - 0.02], [rim * 1.02, half - 0.004]], 28), 0x9da2a8),
    tint(new THREE.CylinderGeometry(rim * 0.72, rim * 0.72, 0.03, 24).rotateZ(Math.PI / 2), 0x6f7378),
    tint(new THREE.CylinderGeometry(0.045, 0.06, 0.04, 16).rotateZ(-Math.PI / 2).translate(half - 0.035, 0, 0), 0xc3c7cc),
  ];
  for (let i = 0; i < spokes; i++) {
    metal.push(tint(box(0.03, rim * 0.95, width, half - 0.045, rim * 0.5, 0).rotateX((i / spokes) * Math.PI * 2), colour));
  }
  return { tyre, metal: merge(metal) };
}

/** Interior simples: painel, mostrador e volante. */
class HatchCockpit {
  readonly object = new THREE.Group();
  private readonly display = new CockpitDisplay();
  private readonly wheel = new THREE.Group();

  constructor(body: THREE.BufferGeometry, cabin: THREE.BufferGeometry, clear: THREE.Material, envMap: THREE.Texture) {
    const lining = new THREE.MeshStandardMaterial({ envMap, color: 0x33363c, roughness: 0.95, side: THREE.BackSide });
    const plastic = new THREE.MeshStandardMaterial({ envMap, vertexColors: true, roughness: 0.8 });
    const dash = smoothCurve([[-0.92, 0.9], [-0.7, 0.955], [-0.5, 0.93], [-0.42, 0.84], [-0.46, 0.6]], 16);
    const profile = new THREE.Shape(dash.map(([z, y]) => new THREE.Vector2(-z, y)));
    const parts = merge([
      tint(new THREE.ExtrudeGeometry(profile, { depth: 1.5, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.75, 0, 0), 0x202227),
      // Capuz do mostrador, saídas de ar, rádio e forro das portas.
      tint(box(0.4, 0.02, 0.17, -0.34, 1.012, -0.48, 0.1), 0x17181b),
      tint(box(0.02, 0.13, 0.15, -0.53, 0.95, -0.47), 0x17181b), tint(box(0.02, 0.13, 0.15, -0.15, 0.95, -0.47), 0x17181b),
      tint(box(0.24, 0.075, 0.02, 0.06, 0.86, -0.42), 0x0c0d0f), tint(box(0.24, 0.05, 0.02, 0.06, 0.77, -0.44), 0x33363b),
      tint(box(0.16, 0.05, 0.02, 0.6, 0.86, -0.42), 0x0c0d0f),
      ...[-1, 1].map((side) => tint(box(0.06, 0.4, 1.4, side * 0.76, 0.72, 0.2), 0x2a2d32)),
    ]);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.25 * 0.55), new THREE.MeshBasicMaterial({ map: this.display.texture, toneMapped: false }));
    screen.position.set(-0.34, 0.947, -0.418);
    screen.rotation.x = -0.15;

    const rim = merge([
      tint(new THREE.TorusGeometry(0.178, 0.0155, 10, 40), 0x141518),
      tint(new THREE.CylinderGeometry(0.052, 0.06, 0.035, 20).rotateX(Math.PI / 2), 0x1c1e22),
      // Três raios: dois quase deitados e um para baixo.
      ...[-0.12, Math.PI + 0.12, -Math.PI / 2].map((turn) => tint(box(0.13, 0.03, 0.012, 0.1, 0, 0).rotateZ(turn), 0x3a3d43)),
    ]);
    this.wheel.add(new THREE.Mesh(rim, plastic));
    const column = new THREE.Group();
    column.position.set(WHEEL_CENTRE.x, WHEEL_CENTRE.y, WHEEL_CENTRE.z);
    column.rotation.x = -0.4;
    column.add(this.wheel);
    this.object.add(new THREE.Mesh(body, [lining, clear]), new THREE.Mesh(cabin, [lining, clear, lining]), new THREE.Mesh(parts, plastic), screen, column);
  }

  update(delta: number, steering: number, speedKmh: number, readout: NonNullable<CarVisualInput['cockpit']>) {
    this.wheel.rotation.z = -steering * 1.5;
    this.display.update(delta, speedKmh, readout);
  }

  dispose() {
    this.display.texture.dispose();
  }
}

/** Hatch de rua original do Racing Lab. Somente visual: não interfere na física. */
export class HatchCar implements CarVisual {
  readonly object = new THREE.Group();
  readonly eye = { x: -0.34, y: 1.125, z: 0.24 };
  private readonly paint: THREE.MeshPhysicalMaterial;
  private readonly accent: THREE.MeshStandardMaterial;
  private readonly brakeLight: THREE.MeshStandardMaterial;
  private readonly wheelMeshes: THREE.InstancedMesh[];
  private readonly wheel = new THREE.Object3D();
  private readonly contact = contactShadow();
  private readonly cockpit: HatchCockpit | null = null;
  private readonly shape: HatchShape;
  private steering = 0;
  private spin = 0;

  constructor(id: HatchId, envMap: THREE.Texture, team: Team, { cockpit = true } = {}) {
    const shape = this.shape = HATCHES[id];
    this.paint = new THREE.MeshPhysicalMaterial({ envMap, metalness: 0.35, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.06, shadowSide: THREE.DoubleSide });
    this.accent = new THREE.MeshStandardMaterial({ envMap, roughness: 0.45 });
    const glass = new THREE.MeshStandardMaterial({ envMap, color: 0x0d1116, roughness: 0.05, metalness: 0.1, envMapIntensity: 1.5, shadowSide: THREE.DoubleSide });
    const black = new THREE.MeshStandardMaterial({ envMap, color: 0x101114, roughness: 0.7, envMapIntensity: 0.6 });
    const gloss = new THREE.MeshStandardMaterial({ envMap, color: 0x0c0d10, roughness: 0.2, envMapIntensity: 1.1 });
    const rubber = new THREE.MeshStandardMaterial({ envMap, color: 0x141517, roughness: 0.88, envMapIntensity: 0.5 });
    const alloy = new THREE.MeshStandardMaterial({ envMap, vertexColors: true, metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide });
    const light = new THREE.MeshStandardMaterial({ envMap, color: 0xffffff, emissive: 0xfff2d8, emissiveIntensity: 1.1, side: THREE.DoubleSide });
    this.brakeLight = new THREE.MeshStandardMaterial({ envMap, color: 0x6a0c0c, emissive: 0xff1a10, emissiveIntensity: 0.4, roughness: 0.3, side: THREE.DoubleSide });
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], castShadow = false) => {
      const part = new THREE.Mesh(geometry, material);
      part.castShadow = castShadow;
      this.object.add(part);
      return part;
    };

    const body = hatchBody(shape), cabin = hatchCabin(shape);
    const clear = new THREE.MeshBasicMaterial({ visible: false });
    add(body, [this.paint, clear], true);
    add(cabin, [this.paint, glass, shape.style.darkRoof ? gloss : this.paint], true);
    add(hatchBumpers(shape), this.paint);
    add(hatchTrim(shape), black, true).receiveShadow = true;
    add(hatchAccents(shape), this.accent);
    add(hatchHeadlights(shape), light);
    add(hatchTailLights(shape), this.brakeLight);
    add(this.plates(), new THREE.MeshStandardMaterial({ map: plateTexture(shape.style.plate), roughness: 0.6 }));
    if (cockpit) {
      this.cockpit = new HatchCockpit(body, cabin, clear, envMap);
      this.cockpit.object.visible = false;
      this.object.add(this.cockpit.object);
    }

    const { tyre, metal } = streetWheel(shape);
    this.wheelMeshes = [new THREE.InstancedMesh(tyre, rubber, 4), new THREE.InstancedMesh(metal, alloy, 4)];
    this.wheelMeshes[0].castShadow = true;
    for (const mesh of this.wheelMeshes) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.object.add(mesh);
    }
    this.contact.scale.set(0.82, 1, 0.84);
    this.object.add(this.contact);
    this.placeWheels();
    this.repaint(team);
  }

  private plates() {
    const { front, rear } = hatchPlates(this.shape);
    return merge([
      new THREE.PlaneGeometry(0.4, 0.12).rotateY(Math.PI).translate(0, front.y, front.z),
      new THREE.PlaneGeometry(0.4, 0.12).translate(0, rear.y, rear.z),
    ]);
  }

  update(deltaSeconds: number, input: CarVisualInput) {
    this.steering += (input.steering * MAX_STEER - this.steering) * (1 - Math.exp(-9 * deltaSeconds));
    this.spin = (this.spin + (input.speedKmh / 3.6 / this.shape.wheelRadius) * deltaSeconds) % (Math.PI * 2);
    this.placeWheels(input.wheelTravel);
    if (this.cockpit) {
      this.cockpit.object.visible = input.cockpit !== undefined;
      if (input.cockpit) this.cockpit.update(deltaSeconds, this.steering / MAX_STEER, input.speedKmh, input.cockpit);
    }
    this.brakeLight.emissiveIntensity = input.braking ? 3 : Gt3Car.lightsOn ? 1.3 : 0.4;
  }

  repaint(team: Team) {
    this.paint.color.set(team.base);
    this.accent.color.set(team.accent);
  }

  /** O interior dos carros de rua não tem retrovisores com imagem. */
  renderMirrors() {}

  private placeWheels(travel: readonly number[] = [0, 0, 0, 0]) {
    const { axle, halfTrack } = this.shape, hub = hubHeight(this.shape);
    const [frontLeft, frontRight, rearLeft, rearRight] = travel;
    this.contact.rotation.set(
      Math.atan((frontLeft + frontRight - rearLeft - rearRight) / (4 * axle)), 0,
      Math.atan((frontRight + rearRight - frontLeft - rearLeft) / (4 * halfTrack)));
    this.contact.position.y = GROUND + CONTACT_LIFT + (frontLeft + frontRight + rearLeft + rearRight) / 4;
    let index = 0;
    for (const z of [-axle, axle]) for (const side of [-1, 1]) {
      // A roda é modelada para o lado direito; no esquerdo ela gira meia volta.
      this.wheel.position.set(side * halfTrack, hub + travel[index], z);
      this.wheel.rotation.set(-this.spin * side, (side === 1 ? 0 : Math.PI) - (z < 0 ? this.steering : 0), 0, 'YXZ');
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

function plateTexture(name: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 76;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#e9ebee'; c.fillRect(0, 0, 256, 76);
  c.fillStyle = '#1d2a4d'; c.fillRect(0, 0, 256, 14);
  c.fillStyle = '#15171b'; c.font = '900 46px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(name, 128, 47);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = ANISOTROPY;
  return texture;
}
