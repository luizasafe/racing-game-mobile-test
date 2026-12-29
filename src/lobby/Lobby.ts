import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { ANISOTROPY } from '../graphics/quality';
import { isGt3, type CarId } from '../physics/carSpecs';
import type { CarVisual } from '../vehicles/CarVisual';
import { Gt3Car } from '../vehicles/Gt3Car';
import type { Team } from '../vehicles/gt3Livery';
import { HatchCar } from '../vehicles/HatchCar';
import { Moods } from './moods';
import { buildLamps, buildRoom, floorGeometry, floorShader, loadRoom, placeFloor, type RoomTextures } from './room';
import showroomPlate from './assets/showroom.webp';
import shadowGt3 from './assets/shadow-gt3.webp';
import shadowHatch from './assets/shadow-hatch.webp';
import { TrackLight } from './trackLight';

// O fundo dos menus: uma garagem com uma luminária em forma de Interlagos e o carro
// do jogador. É uma cena à parte; enquanto ela aparece, a pista nem é desenhada.

/** Prévia do novo lobby (`?lobby=novo`): o fundo é uma imagem e só o carro é 3D. */
export const SHOWROOM = new URLSearchParams(window.location.search).get('lobby') === 'novo';
/** Medidas da imagem: tamanho, linha do horizonte e distância focal que casam com o palco. */
const PLATE = { width: 2000, height: 1125, horizon: 545, focal: 2298, cropTop: 140 };

/** `fast`: reflexo simplificado no chão. `full`: espelho de verdade e brilho nas luzes. */
export type LobbyQuality = 'fast' | 'full';

/** O que os menus pedem ao fundo. */
export interface LobbyView {
  /** Menu inicial, fila de carros ou um painel cobrindo a esquerda. */
  place: 'home' | 'garage' | 'aside';
  car: CarId;
  /** Modo marcado, que também escolhe o clima; quebrado no meio do arrasto. */
  mode: number;
}

const POSES = {
  home: { eye: [-0.95, 1.02, 8.7], target: [-0.5, 1.2, 0] },
  garage: { eye: [-0.3, 1.2, 8.9], target: [-0.3, 1.2, 0] },
  aside: { eye: [-3, 1.05, 9.4], target: [-2.55, 1.2, 0] },
} as const;
/** Abertura da câmera na tela do iPhone; em telas mais altas ela abre para manter a largura. */
const FOV = 27.5, WIDEST = 844 / 390;
/** Giro do carro sozinho e na fila, e a distância entre os carros dela. */
const TURN = { home: 128 * Math.PI / 180, garage: 158 * Math.PI / 180 };
const SPACING = 3.25, SET_BACK = 1.6;
/** Carros da fila mais longe que isto, em vagas, ficam fora do quadro ou da garagem. */
const REACH = 2.4;
/** O modelo tem o chão um pouco acima do zero. */
const CAR_Y = -0.037;
const EXPOSURE = 1;
/** Nitidez, da maior para a menor: cai um degrau se os quadros demorarem. */
const RATIOS = [2, 1.5, 1.2];
const SLOW_MS = 25, WINDOW_MS = 2000;

interface ShowCar {
  id: CarId;
  visual: CarVisual;
  shadow: THREE.MeshBasicMaterial;
  /** Materiais com a força de cada um, para apagar e acender o carro. */
  lit: { material: THREE.MeshStandardMaterial; reflection: number; lamp: number }[];
}

export class Lobby {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, WIDEST, 0.1, 120);
  private readonly light = new TrackLight();
  pulseMap() { this.light.pulse(); }
  private readonly cars: ShowCar[] = [];
  private textures: RoomTextures | null = null;
  private moods: Moods | null = null;
  private environment: THREE.Texture | null = null;
  private shadows: Record<'gt3' | 'hatch', THREE.Texture> | null = null;
  private floors: Partial<Record<LobbyQuality, THREE.Mesh>> = {};
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private quality: LobbyQuality = 'fast';

  // O que está na tela, sempre a caminho do que os menus pediram.
  private garage = 0;
  private aside = 0;
  private mode = 0;
  private rush = 0;
  private spot = 0;
  private dim = 0;
  private shown: CarId = 'gt3';
  private clock = 0;
  private started = false;
  /** Câmera ainda chegando depois de uma passagem de tela: 1 no começo; negativo quando volta. */
  private arrival = 0;
  private arriving: 1 | -1 | 0 = 0;

  private step = 0;
  private slowMs = 0;
  private slowFrames = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly ids: readonly CarId[], private readonly teamOf: (car: CarId) => Team) {
    this.scene.background = new THREE.Color(0);
  }

  get ready() { return this.environment !== null; }

  /** Baixa as imagens e fotografa a garagem em cada clima, para o carro refleti-la. */
  async load() {
    const anisotropy = Math.min(ANISOTROPY, this.renderer.capabilities.getMaxAnisotropy());
    const loader = new THREE.TextureLoader();
    const moods = await Moods.load(this.renderer);
    const [textures, gt3, hatch] = await Promise.all([loadRoom(anisotropy, moods), loader.loadAsync(shadowGt3), loader.loadAsync(shadowHatch)]);
    for (const shadow of [gt3, hatch]) shadow.colorSpace = THREE.SRGBColorSpace;
    this.moods = moods;
    this.textures = textures;
    this.shadows = { gt3, hatch };
    this.scene.add(buildRoom(textures, moods.yard), this.light.object);
    this.useFloor('fast');
    const { lamps, tint } = buildLamps(), generator = new THREE.PMREMGenerator(this.renderer);
    this.scene.add(lamps);
    this.light.forReflections(true);
    const position = new THREE.Vector3(0, 0.75, 0.6);
    this.environment = moods.photograph(() => {
      tint(moods.lamps);
      return generator.fromScene(this.scene, 0, 0.1, 100, { size: 256, position });
    });
    this.light.forReflections(false);
    this.scene.remove(lamps);
    lamps.traverse((lamp) => { if (lamp instanceof THREE.Mesh) { lamp.geometry.dispose(); (lamp.material as THREE.Material).dispose(); } });
    generator.dispose();
    this.useFloor(this.quality);
    if (SHOWROOM) this.useShowroom(await loader.loadAsync(showroomPlate), this.scene.children.find((child) => child !== this.light.object)!);
  }

  private plate: THREE.Texture | null = null;

  private useShowroom(plate: THREE.Texture, room: THREE.Object3D) {
    plate.colorSpace = THREE.SRGBColorSpace;
    this.plate = plate;
    this.scene.background = plate;
    this.scene.remove(room, this.light.object, ...Object.values(this.floors));
    // As luminárias do teto e os refletores da pista da imagem, agora sobre o carro.
    this.scene.add(new THREE.HemisphereLight(0xdfeaff, 0x2a2e38, 1.6));
    for (const [color, strength, x, y, z] of [[0xffffff, 2.2, -3, 5, 6], [0x9fc4ff, 2.2, 6, 3, -4], [0xffd9b8, 1, -7, 2, -1]]) {
      const lamp = new THREE.DirectionalLight(color, strength);
      lamp.position.set(x, y, z);
      this.scene.add(lamp);
    }
  }

  /** A imagem cobre a tela e a câmera acompanha o mesmo recorte, para o carro pousar no palco. */
  private frameShowroom() {
    const { camera } = this, size = this.renderer.getSize(new THREE.Vector2());
    const scale = Math.max(size.x / PLATE.width, size.y / PLATE.height);
    const width = PLATE.width * scale, height = PLATE.height * scale;
    const left = (width - size.x) / 2, top = Math.min(PLATE.cropTop * scale, height - size.y);
    const plate = this.plate!;
    plate.repeat.set(size.x / width, size.y / height);
    plate.offset.set(left / width, 1 - (top + size.y) / height);
    camera.position.set(0, 1.57, 11.8);
    camera.lookAt(0, 1.57, 0);
    camera.fov = 2 * Math.atan(PLATE.height / 2 / PLATE.focal) * 180 / Math.PI;
    camera.aspect = PLATE.width / PLATE.height;
    camera.setViewOffset(width, height, left, top + (PLATE.height / 2 - PLATE.horizon) * scale, size.x, size.y);
  }

  /** O carro de cabeça para baixo e quase transparente: o reflexo no piso molhado. */
  private reflect(car: THREE.Object3D) {
    const copy = car.clone(true);
    const dimmed = new Map<THREE.Material, THREE.Material>();
    copy.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const fade = (material: THREE.Material) => {
        let other = dimmed.get(material);
        if (!other) {
          other = material.clone();
          other.transparent = true;
          other.opacity = 0.13;
          dimmed.set(material, other);
        }
        return other;
      };
      part.material = Array.isArray(part.material) ? part.material.map(fade) : fade(part.material);
      part.renderOrder = -1;
    });
    return copy;
  }

  setQuality(quality: LobbyQuality) {
    this.quality = quality;
    this.step = this.slowMs = this.slowFrames = 0;
    if (this.ready && !this.plate) this.useFloor(quality);
  }

  repaint() {
    for (const { id, visual } of this.cars) visual.repaint(this.teamOf(id));
  }

  /** Fração da tela escolhida nas opções; `null` deixa o lobby se ajustar. */
  resolution: number | null = null;

  get pixelRatio() {
    if (this.resolution !== null) return window.devicePixelRatio * this.resolution;
    return Math.min(window.devicePixelRatio, RATIOS[this.step]);
  }

  /** Escondido por uma passagem: a tela nova aparece já no lugar, com a câmera terminando de chegar. */
  arrive(back: boolean) { this.arriving = back ? -1 : 1; }

  /** Sem o menu na tela, devolve a memória das imagens do tamanho da tela. */
  leave() {
    this.started = false;
    this.composer?.dispose();
    this.bloom?.dispose();
    this.composer = this.bloom = null;
    const mirror = this.floors.full;
    if (mirror && this.quality === 'full') {
      this.scene.remove(mirror);
      (mirror as Reflector).dispose();
      mirror.geometry.dispose();
      delete this.floors.full;
    }
  }

  render(delta: number, view: LobbyView) {
    const { renderer } = this;
    if (!this.plate && !this.floors[this.quality]?.parent) this.useFloor(this.quality);
    this.watchPace(delta);
    const ratio = this.pixelRatio;
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    this.move(delta, view);

    const { toneMapping, toneMappingExposure } = renderer;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    if (this.quality === 'full' || this.plate) this.compose();
    else renderer.render(this.scene, this.camera);
    renderer.toneMapping = toneMapping;
    renderer.toneMappingExposure = toneMappingExposure;
  }

  private watchPace(delta: number) {
    this.slowMs += delta * 1000;
    this.slowFrames++;
    if (this.slowMs < WINDOW_MS) return;
    // Os primeiros quadros preparam a cena e não contam.
    if (this.clock > 4 && this.slowMs / this.slowFrames > SLOW_MS) this.step = Math.min(this.step + 1, RATIOS.length - 1);
    this.slowMs = this.slowFrames = 0;
  }

  private compose() {
    const { renderer } = this, size = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio();
    const width = Math.round(size.x * ratio), height = Math.round(size.y * ratio);
    if (!this.composer) {
      this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 }));
      this.composer.setPixelRatio(1);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(width / 2, height / 2), this.plate ? 0.22 : 0.2, this.plate ? 0.45 : 0.6, this.plate ? 1.6 : 1.2);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    if (this.composer.renderTarget1.width !== width || this.composer.renderTarget1.height !== height) {
      this.composer.setSize(width, height);
      this.bloom!.setSize(width / 2, height / 2);
    }
    if (this.plate) return this.composer.render();
    const mirror = this.floors.full as Reflector, target = mirror.getRenderTarget();
    const half = [Math.round(width / 2), Math.round(height / 2)] as const;
    if (target.width !== half[0] || target.height !== half[1]) target.setSize(...half);
    this.composer.render();
  }

  private useFloor(quality: LobbyQuality) {
    for (const floor of Object.values(this.floors)) this.scene.remove(floor);
    let floor = this.floors[quality];
    if (!floor) {
      const shader = floorShader(this.textures!, quality === 'full');
      if (quality === 'full') {
        const mirror = new Reflector(floorGeometry(), { textureWidth: 512, textureHeight: 256, multisample: 4, shader });
        const { texture } = mirror.getRenderTarget(), { uniforms } = mirror.material as THREE.ShaderMaterial;
        texture.generateMipmaps = true;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        for (const name of ['light', 'surface', 'sky'] as const) uniforms[name].value = this.textures![name];
        floor = mirror;
      } else {
        floor = new THREE.Mesh(floorGeometry(), new THREE.ShaderMaterial(shader));
      }
      placeFloor(floor);
      this.floors[quality] = floor;
    }
    this.light.glow = quality === 'full' ? 0.45 : 1.35;
    this.scene.add(floor);
  }

  /** Cada carro é montado na primeira vez em que aparece. */
  private carOf(id: CarId): ShowCar {
    const known = this.cars.find((car) => car.id === id);
    if (known) return known;
    const reflections = this.environment!;
    const visual: CarVisual = isGt3(id)
      ? new Gt3Car(this.renderer, reflections, { team: this.teamOf(id), cockpit: false, detail: 1, model: id })
      : new HatchCar(id, reflections, this.teamOf(id), { cockpit: false });
    visual.update(1, { speedKmh: 0, steering: 0, braking: false });
    const materials = new Set<THREE.MeshStandardMaterial>();
    visual.object.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      for (const material of [part.material].flat()) {
        if (material instanceof THREE.MeshStandardMaterial) materials.add(material);
        // A sombra de contato da pista: aqui o carro leva a da garagem.
        else if (material instanceof THREE.MeshBasicMaterial && material.map) part.visible = false;
      }
    });
    const lit = [...materials].map((material) => {
      material.envMap = reflections;
      if (material instanceof THREE.MeshPhysicalMaterial) {
        material.roughness = 0.3; material.metalness = 0.5; material.clearcoatRoughness = 0.03;
      } else if (!material.map && material.roughness >= 0.5 && material.color.r < 0.03) {
        // Peças pretas embaixo do carro: sem isto, refletiriam a luz que a lataria tapa.
        material.roughness = 0.7; material.envMapIntensity *= 0.3;
      }
      const red = this.plate && material.emissive.r > 0.6 && material.emissive.b < 0.3;
      const lamp = material.emissive.b > 0.6 ? (isGt3(id) ? 9 : 2) : red ? 4 : material.emissiveIntensity;
      return { material, reflection: material.envMapIntensity * (this.plate ? 1.15 : 1), lamp: this.plate && lamp > 5 ? 5 : lamp };
    });
    const mirrored = this.plate ? this.reflect(visual.object) : null;
    const shadow = new THREE.MeshBasicMaterial({
      map: this.shadows![isGt3(id) ? 'gt3' : 'hatch'], blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, toneMapped: false,
    });
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(4, 7).rotateX(-Math.PI / 2), shadow);
    patch.position.y = -CAR_Y + 0.004;
    visual.object.add(patch);
    this.scene.add(visual.object);
    if (mirrored) {
      mirrored.scale.y = -1;
      mirrored.rotation.y = TURN.home;
      mirrored.position.y = 2 * -CAR_Y + CAR_Y;
      this.scene.add(mirrored);
    }
    const car = { id, visual, shadow, lit };
    this.cars.push(car);
    return car;
  }

  private move(delta: number, { place, car, mode }: LobbyView) {
    const toward = (value: number, target: number, speed: number) => target + (value - target) * Math.exp(-speed * delta);
    const index = this.ids.indexOf(car);
    this.clock += delta;
    if (!this.started) {
      // Ao abrir, a cena já nasce no lugar e só a luz acende.
      this.started = true;
      this.shown = car; this.mode = mode; this.spot = index;
      this.garage = place === 'garage' ? 1 : 0;
      this.aside = place === 'aside' ? 1 : 0;
      this.dim = 1;
      this.moods!.jump(mode);
    }
    if (this.arriving) {
      this.arrival = this.arriving;
      this.arriving = 0;
      this.garage = place === 'garage' ? 1 : 0;
      this.aside = place === 'aside' ? 1 : 0;
      this.shown = car; this.spot = index; this.dim = 0;
    }
    this.arrival = toward(this.arrival, 0, 4.5);
    this.garage = toward(this.garage, place === 'garage' ? 1 : 0, 5.5);
    this.aside = toward(this.aside, place === 'aside' ? 1 : 0, 5.5);
    const before = this.mode;
    this.mode = toward(this.mode, mode, 9);
    this.rush = toward(this.rush, delta ? THREE.MathUtils.clamp((this.mode - before) / delta / 4, -1, 1) : 0, 10);
    this.light.setMode(this.mode, this.rush);
    this.moods!.move(delta, mode);

    // Na fila os carros deslizam; fora dela, a luz do carro cai, ele é trocado e ela volta.
    const inRow = this.garage > 0.05;
    if (inRow) {
      this.spot = toward(this.spot, index, 7);
      this.shown = car;
      this.dim = toward(this.dim, 0, 4);
    } else if (this.shown !== car) {
      this.dim = Math.min(1, this.dim + delta * 7);
      if (this.dim === 1) { this.shown = car; this.spot = index; }
    } else {
      this.spot = index;
      this.dim = toward(this.dim, 0, 4);
    }
    // Um carro novo por quadro, no máximo, para a fila não travar ao abrir.
    let building = false;
    this.ids.forEach((id, i) => {
      const away = i - this.spot, hero = id === this.shown;
      const wanted = hero || (this.garage > 0.02 && Math.abs(away) < REACH);
      if (!wanted) {
        const parked = this.cars.find((other) => other.id === id);
        if (parked) parked.visual.object.visible = false;
        return;
      }
      if (!hero && !this.cars.some((other) => other.id === id)) {
        if (building) return;
        building = true;
      }
      this.placeCar(this.carOf(id), away, hero);
    });

    const { camera } = this, drift = Math.sin(this.clock * 0.22) * 0.2;
    const blend = (axis: 0 | 1 | 2, key: 'eye' | 'target') => POSES.home[key][axis]
      + (POSES.garage[key][axis] - POSES.home[key][axis]) * this.garage + (POSES.aside[key][axis] - POSES.home[key][axis]) * this.aside;
    camera.position.set(blend(0, 'eye') + drift, blend(1, 'eye'), blend(2, 'eye') + this.arrival * 1.1);
    camera.lookAt(blend(0, 'target'), blend(1, 'target'), blend(2, 'target'));
    if (this.plate) return this.frameShowroom();
    const size = this.renderer.getSize(new THREE.Vector2()), aspect = size.x / Math.max(size.y, 1);
    const height = Math.tan(FOV / 2 * Math.PI / 180) * Math.max(1, WIDEST / aspect);
    const fov = Math.min(60, 2 * Math.atan(height) * 180 / Math.PI);
    if (camera.aspect !== aspect || camera.fov !== fov) {
      camera.aspect = aspect; camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  private placeCar({ visual, shadow, lit }: ShowCar, away: number, hero: boolean) {
    const { object } = visual, off = Math.min(1, Math.abs(away)), row = this.garage;
    object.visible = true;
    object.position.set(away * SPACING * row, CAR_Y, (0.5 - off * SET_BACK) * row);
    object.rotation.y = TURN.home + (TURN.garage - TURN.home) * row;
    // O escolhido fica aceso; os vizinhos, na penumbra, somem perto do limite da fila.
    const edge = THREE.MathUtils.clamp((REACH - Math.abs(away)) * 2.5, 0, 1);
    const level = (1 - off * 0.45) * edge * (hero ? 1 - this.dim : row);
    for (const { material, reflection, lamp } of lit) {
      material.envMapIntensity = reflection * level;
      material.emissiveIntensity = lamp * level * (hero ? 1 - off * 0.95 : 0.05);
    }
    // Uma sombra que some junto com o carro que ainda está entrando.
    const weight = hero ? 1 : row * edge;
    shadow.opacity = weight;
    object.visible = hero || weight > 0.02;
  }

  dispose() {
    this.leave();
    this.moods?.dispose();
    for (const { visual } of this.cars) visual.dispose();
  }
}
