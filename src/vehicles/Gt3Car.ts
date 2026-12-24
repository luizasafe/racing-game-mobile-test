import * as THREE from 'three';
import { AXLE, GROUND, HUB_Y, TRACK, WHEEL_RADIUS } from './carShape';
import { blackParts, buildShell, carbonParts, grilles, headlights, mirrorPods, paintedParts, tailLights } from './carParts';
import { wheelGeometries } from './carWheels';
import { ANISOTROPY } from '../graphics/quality';
import { NOT_IN_MIRRORS, OWN_BODY } from '../graphics/layers';
import { Gt3Cockpit, type CockpitReadout } from './Gt3Cockpit';
import { createGlassTexture, createLiveryTexture, createMeshTexture, createTyreTexture, TEAM, type Team } from './gt3Livery';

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

/** Quais pontos de uma peça têm a cor principal ou a de destaque da equipe. */
function teamSpots(colours: THREE.BufferAttribute) {
  const find = (value: string) => {
    const { r, g, b } = new THREE.Color(value), found: number[] = [];
    for (let i = 0; i < colours.count; i++) {
      if (Math.abs(colours.getX(i) - r) + Math.abs(colours.getY(i) - g) + Math.abs(colours.getZ(i) - b) < 1e-3) found.push(i);
    }
    return found;
  };
  return { base: find(TEAM.base), accent: find(TEAM.accent) };
}

/** GT3 original do Racing Lab. Somente visual: não interfere na física. */
export class Gt3Car {
  readonly object = new THREE.Group();
  private readonly wheelMeshes: THREE.InstancedMesh[];
  private readonly calipers: THREE.InstancedMesh;
  private readonly wheel = new THREE.Object3D();
  private spin = 0;
  private readonly brakeLight: THREE.MeshStandardMaterial;
  /** Só no carro do jogador; os outros são vistos sempre de fora. */
  private readonly cockpit: Gt3Cockpit | null = null;
  private readonly contact = contactShadow();
  /** Lanternas de todos os carros acesas, como é obrigatório na chuva. */
  static lightsOn = false;
  private steering = 0;
  private readonly pods: THREE.Mesh;
  private readonly paint: THREE.MeshPhysicalMaterial;
  private readonly glass: THREE.MeshStandardMaterial;
  private readonly drawLivery: (team: Team) => { paint: THREE.Texture; glass: THREE.Texture };
  private team: Team;
  /** Como cada material e sombra eram antes de o carro virar fantasma. */
  private solidLook: { materials: { material: THREE.Material; transparent: boolean }[]; casters: THREE.Object3D[] } | null = null;

  constructor(renderer: THREE.WebGLRenderer, envMap: THREE.Texture, { team = TEAM, cockpit = true } = {}) {
    const anisotropy = Math.min(ANISOTROPY, renderer.capabilities.getMaxAnisotropy());
    const detail = cockpit ? 1 : 0.5;
    const glossy = { envMap, metalness: 0.2, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.05, vertexColors: true };
    this.team = team;
    this.drawLivery = (colours) => ({ paint: createLiveryTexture(anisotropy, colours, detail), glass: createGlassTexture(anisotropy, colours, detail) });
    const livery = this.drawLivery(team);
    const paint = this.paint = new THREE.MeshPhysicalMaterial({ ...glossy, color: 0xd6d6d6, map: livery.paint });
    const plainPaint = new THREE.MeshPhysicalMaterial({ ...glossy, color: 0xd6d6d6, side: THREE.DoubleSide });
    const glass = this.glass = new THREE.MeshStandardMaterial({ envMap, map: livery.glass, roughness: 0.05, envMapIntensity: 1.5 });
    const carbon = new THREE.MeshStandardMaterial({ envMap, color: 0x1b1d21, metalness: 0.2, roughness: 0.5, envMapIntensity: 0.9, side: THREE.DoubleSide });
    const black = new THREE.MeshStandardMaterial({ envMap, color: 0x0b0c0f, roughness: 0.7, envMapIntensity: 0.6, side: THREE.DoubleSide });
    const mesh = new THREE.MeshStandardMaterial({ envMap, map: createMeshTexture(anisotropy), roughness: 0.6, envMapIntensity: 0.6 });
    const rubber = new THREE.MeshStandardMaterial({ envMap, map: createTyreTexture(anisotropy), roughness: 0.86, envMapIntensity: 0.55 });
    const alloy = new THREE.MeshStandardMaterial({ envMap, vertexColors: true, metalness: 0.7, roughness: 0.34, side: THREE.DoubleSide });
    const lamp = new THREE.MeshStandardMaterial({ envMap, color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 1.6 });
    this.brakeLight = new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff1a10, emissiveIntensity: 0.55 });

    // A carroceria é uma casca aberta: a sombra usa os dois lados, para não ter furos que mudam nas curvas.
    for (const material of [paint, glass]) material.shadowSide = THREE.DoubleSide;
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, castShadow = false) => {
      const part = new THREE.Mesh(geometry, material);
      part.castShadow = castShadow;
      this.object.add(part);
      return part;
    };

    const { shell, windows } = buildShell();
    const body: THREE.Object3D[] = [add(shell, paint, true)];
    // De dentro, os vidros não aparecem (só têm face externa) e a chapa ganha forro escuro.
    if (cockpit) {
      this.cockpit = new Gt3Cockpit(shell, envMap);
      this.object.add(this.cockpit.object);
    }
    body.push(add(windows, glass, true));
    // Recebem sombra: sem ela, o sol acenderia as caixas de roda por dentro da lataria.
    const wing = add(carbonParts(), carbon, true);
    wing.receiveShadow = true;
    body.push(wing);
    add(blackParts(), black, true).receiveShadow = true;
    add(grilles(), mesh);
    add(paintedParts(TEAM), plainPaint, true);
    this.pods = add(mirrorPods(TEAM), plainPaint, true);
    add(headlights(), lamp);
    add(tailLights(), this.brakeLight);

    // As quatro rodas saem em uma chamada por material; as pinças de freio não giram.
    const { tyre, metal, caliper } = wheelGeometries(TEAM);
    this.wheelMeshes = [new THREE.InstancedMesh(tyre, rubber, 4), new THREE.InstancedMesh(metal, alloy, 4)];
    this.wheelMeshes[0].castShadow = true;
    this.calipers = new THREE.InstancedMesh(caliper, alloy, 4);
    for (const instances of [...this.wheelMeshes, this.calipers]) {
      instances.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      instances.frustumCulled = false;
      this.object.add(instances);
    }
    this.placeWheels();
    this.object.add(this.contact);
    this.tintParts();
    // Nos retrovisores, do próprio carro só aparecem a lateral e a asa.
    if (cockpit) {
      for (const part of this.object.children) part.layers.set(NOT_IN_MIRRORS);
      for (const part of body) part.layers.enable(OWN_BODY);
    }
  }

  update(deltaSeconds: number, input: CarVisualInput) {
    this.steering += (input.steering * MAX_STEER - this.steering) * (1 - Math.exp(-9 * deltaSeconds));
    this.spin = (this.spin + (input.speedKmh / 3.6 / WHEEL_RADIUS) * deltaSeconds) % (Math.PI * 2);
    this.placeWheels(input.wheelTravel);
    if (this.cockpit) this.cockpit.object.visible = input.cockpit !== undefined;
    // De dentro, os retrovisores são os do interior, com a imagem de trás.
    this.pods.visible = input.cockpit === undefined;
    if (input.cockpit) this.cockpit?.update(deltaSeconds, this.steering / MAX_STEER, input.speedKmh, input.cockpit);
    this.brakeLight.emissiveIntensity = input.braking ? 3.2 : Gt3Car.lightsOn ? 1.5 : 0.55;
  }

  /** Troca a cor e o número do carro. */
  repaint(team: Team) {
    if (team === this.team) return;
    this.team = team;
    const livery = this.drawLivery(team);
    this.paint.map?.dispose();
    this.glass.map?.dispose();
    this.paint.map = livery.paint;
    this.glass.map = livery.glass;
    this.cockpit?.repaint(team);
    this.tintParts();
  }

  /** As peças são modeladas nas cores do carro laranja; aqui cada ponto delas vai para as da equipe. */
  private tintParts() {
    this.object.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !(part.geometry as THREE.BufferGeometry).attributes.color) return;
      const { geometry } = part as { geometry: THREE.BufferGeometry }, colours = geometry.attributes.color as THREE.BufferAttribute;
      const spots = (geometry.userData.team ??= teamSpots(colours)) as ReturnType<typeof teamSpots>;
      for (const key of ['base', 'accent'] as const) {
        if (!spots[key].length) continue;
        const { r, g, b } = new THREE.Color(this.team[key]);
        for (const i of spots[key]) colours.setXYZ(i, r, g, b);
        colours.needsUpdate = true;
      }
    });
  }

  /** Quanto o carro aparece: 1 é o carro normal; menos que isso, um fantasma sem sombra. */
  setOpacity(opacity: number) {
    const ghost = opacity < 1;
    if (ghost && !this.solidLook) {
      const materials = new Set<THREE.Material>(), casters: THREE.Object3D[] = [];
      this.object.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        for (const material of [part.material].flat()) materials.add(material);
        if (part.castShadow) casters.push(part);
      });
      this.solidLook = { materials: [...materials].map((material) => ({ material, transparent: material.transparent })), casters };
      this.changeLook(true);
    } else if (!ghost && this.solidLook) {
      this.changeLook(false);
      this.solidLook = null;
    }
    this.solidLook?.materials.forEach(({ material }) => { material.opacity = opacity; });
  }

  private changeLook(ghost: boolean) {
    for (const { material, transparent } of this.solidLook!.materials) {
      material.transparent = ghost || transparent;
      material.opacity = 1;
      material.needsUpdate = true;
    }
    for (const part of this.solidLook!.casters) part.castShadow = !ghost;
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
      this.wheel.rotation.x = 0;
      this.wheel.updateMatrix();
      this.calipers.setMatrixAt(index, this.wheel.matrix);
      index++;
    }
    for (const mesh of [...this.wheelMeshes, this.calipers]) mesh.instanceMatrix.needsUpdate = true;
  }

  /** Redesenha os retrovisores, se a câmera estiver dentro do carro. */
  renderMirrors(renderer: THREE.WebGLRenderer, scene: THREE.Scene, width: number, economy: boolean) {
    if (this.cockpit?.object.visible) this.cockpit.mirrors.render(renderer, scene, this.object, width, economy);
  }

  dispose() {
    this.cockpit?.dispose();
  }
}
