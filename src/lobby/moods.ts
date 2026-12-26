import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import lightDawn from './assets/light-dawn.webp';
import lightDay from './assets/light-day.webp';
import lightNight from './assets/light-night.webp';
import lightPurple from './assets/light-purple.webp';
import lightStrips from './assets/light-strips.webp';
import lightTube from './assets/light-tube.webp';
import skyDawn from './assets/sky-dawn.webp';
import skyDay from './assets/sky-day.webp';
import skyNight from './assets/sky-night.webp';
import skyPurple from './assets/sky-purple.webp';

// O clima de cada modo do lobby: o céu que aparece na porta e a luz que entra por
// ela. A luz de cada fonte vem calculada em separado; aqui elas são somadas numa
// imagem só, que a sala usa como se fosse uma. A soma só é refeita enquanto muda.

type Colour = readonly [number, number, number];
interface Mood {
  sky: string;
  light: string;
  /** Luz que corresponde ao branco de `light`. */
  scale: number;
  /** Força do céu na porta, e da luz que ele joga na sala. */
  skyPower: number;
  daylight: number;
  /** Quanto as luminárias da garagem iluminam, e a cor delas. */
  tube: Colour;
  strips: Colour;
  /** Luz sobre o pátio lá fora. */
  yard: Colour;
}

/** Na ordem dos modos do menu inicial (`RaceStart`); um modo a mais recomeça a lista. */
const MOODS: readonly Mood[] = [
  { sky: skyDay, light: lightDay, scale: 2.6768, skyPower: 1.25, daylight: 1, tube: [1.3, 1.24, 1.12], strips: [1.5, 1.42, 1.28], yard: [2.3, 2.2, 2] },
  { sky: skyNight, light: lightNight, scale: 0.822, skyPower: 1.6, daylight: 1, tube: [0.42, 0.55, 0.98], strips: [0.14, 0.2, 0.42], yard: [0.12, 0.15, 0.26] },
  { sky: skyDawn, light: lightDawn, scale: 1.7773, skyPower: 1.15, daylight: 1, tube: [0.6, 0.9, 1.1], strips: [0.4, 0.66, 0.85], yard: [0.4, 0.55, 0.7] },
  { sky: skyPurple, light: lightPurple, scale: 1.5908, skyPower: 1.3, daylight: 1, tube: [0.95, 0.52, 1.02], strips: [0.85, 0.42, 0.82], yard: [0.75, 0.34, 0.52] },
];
const TUBE_SCALE = 1.3125, STRIPS_SCALE = 1.3906;
/** Rapidez da troca, e a diferença em que ela é dada por terminada. */
const SPEED = 4.5, DONE = 0.002;

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const MIX = /* glsl */`
uniform sampler2D a, b, c, d;
uniform vec4 weights;
varying vec2 vUv;
vec3 mixed() {
  return texture2D(a, vUv).rgb * weights.x + texture2D(b, vUv).rgb * weights.y + texture2D(c, vUv).rgb * weights.z + texture2D(d, vUv).rgb * weights.w;
}`;

function mixer(images: readonly THREE.Texture[], extra = '', sum = 'mixed()', uniforms: Record<string, THREE.IUniform> = {}) {
  const [a, b, c, d] = images;
  return new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { a: { value: a }, b: { value: b }, c: { value: c }, d: { value: d }, weights: { value: new THREE.Vector4() }, ...uniforms },
    vertexShader: VERTEX, depthTest: false, depthWrite: false,
    fragmentShader: `${MIX}\n${extra}\nvoid main() { gl_FragColor = vec4(${sum}, 1.0); }`,
  }));
}

function canvasFor(image: THREE.Texture) {
  const { width, height } = image.image as { width: number; height: number };
  return new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
}

export class Moods {
  /** Luz lá fora, e a das luminárias no reflexo do carro: mais neutra, para a pintura não mudar de cor. */
  readonly yard = new THREE.Color();
  readonly lamps = new THREE.Vector3();
  private readonly weights: number[] = MOODS.map((_, i) => (i ? 0 : 1));
  private readonly sky: THREE.WebGLRenderTarget;
  private readonly light: THREE.WebGLRenderTarget;
  private readonly skyMixer: FullScreenQuad;
  private readonly lightMixer: FullScreenQuad;
  private reflections: { photos: THREE.WebGLRenderTarget[]; mixed: THREE.WebGLRenderTarget; mixer: FullScreenQuad } | null = null;

  private constructor(private readonly renderer: THREE.WebGLRenderer, skies: THREE.Texture[], lights: THREE.Texture[], tube: THREE.Texture, strips: THREE.Texture) {
    this.sky = canvasFor(skies[0]);
    this.light = canvasFor(tube);
    this.skyMixer = mixer(skies);
    this.lightMixer = mixer(lights, 'uniform sampler2D tube, strips; uniform vec3 tubePower, stripsPower;',
      'mixed() + texture2D(tube, vUv).rgb * tubePower + texture2D(strips, vUv).rgb * stripsPower',
      { tube: { value: tube }, strips: { value: strips }, tubePower: { value: new THREE.Vector3() }, stripsPower: { value: new THREE.Vector3() } });
    this.paint();
  }

  static async load(renderer: THREE.WebGLRenderer) {
    const loader = new THREE.TextureLoader();
    const images = await Promise.all([...MOODS.map(({ sky }) => sky), ...MOODS.map(({ light }) => light), lightTube, lightStrips].map((url) => loader.loadAsync(url)));
    for (const image of images) {
      image.colorSpace = THREE.SRGBColorSpace;
      image.generateMipmaps = false;
      image.minFilter = THREE.LinearFilter;
    }
    const n = MOODS.length;
    return new Moods(renderer, images.slice(0, n), images.slice(n, 2 * n), images[2 * n], images[2 * n + 1]);
  }

  get skyTexture() { return this.sky.texture; }
  get lightTexture() { return this.light.texture; }

  /** Uma foto do ambiente por clima; `photograph` é chamada com a sala já naquela luz. */
  photograph(photograph: () => THREE.WebGLRenderTarget) {
    const photos = MOODS.map((_, mood) => { this.jump(mood); return photograph(); });
    const { width, height, texture } = photos[0];
    const mixed = new THREE.WebGLRenderTarget(width, height, {
      type: texture.type, format: THREE.RGBAFormat, magFilter: texture.magFilter, minFilter: texture.minFilter, generateMipmaps: false, depthBuffer: false,
    });
    // O three.js reconhece por aqui o formato da foto do ambiente.
    mixed.texture.mapping = texture.mapping;
    (mixed.texture as THREE.Texture & { isPMREMTexture?: boolean }).isPMREMTexture = true;
    this.reflections = { photos, mixed, mixer: mixer(photos.map((photo) => photo.texture)) };
    this.jump(0);
    return mixed.texture;
  }

  /** `mode` pode ser quebrado, no meio do arrasto. */
  move(delta: number, mode: number) {
    const ease = 1 - Math.exp(-SPEED * delta);
    let left = 0;
    this.each(mode, (i, target) => { left = Math.max(left, Math.abs(target - this.weights[i])); });
    if (left === 0) return;
    this.each(mode, (i, target) => { this.weights[i] = left < DONE ? target : this.weights[i] + (target - this.weights[i]) * ease; });
    this.paint();
  }

  jump(mode: number) {
    this.each(mode, (i, target) => { this.weights[i] = target; });
    this.paint();
  }

  private each(mode: number, use: (mood: number, target: number) => void) {
    const n = MOODS.length, place = THREE.MathUtils.euclideanModulo(mode, n), low = Math.floor(place) % n, part = place - Math.floor(place);
    for (let i = 0; i < n; i++) use(i, (i === low ? 1 - part : 0) + (i === (low + 1) % n ? part : 0));
  }

  private paint() {
    const { renderer, weights } = this, before = renderer.getRenderTarget();
    const run = (quad: FullScreenQuad, target: THREE.WebGLRenderTarget, power: (mood: Mood) => number) => {
      const { uniforms } = quad.material as THREE.ShaderMaterial;
      (uniforms.weights.value as THREE.Vector4).fromArray(MOODS.map((mood, i) => weights[i] * power(mood)));
      renderer.setRenderTarget(target);
      quad.render(renderer);
    };
    const total = (colour: (mood: Mood) => Colour) => ([0, 1, 2] as const).map((channel) => MOODS.reduce((sum, mood, i) => sum + weights[i] * colour(mood)[channel], 0));
    const { tubePower, stripsPower } = (this.lightMixer.material as THREE.ShaderMaterial).uniforms;
    const strips = total((mood) => mood.strips), level = Math.max(0.5, (strips[0] + strips[1] + strips[2]) / 3);
    this.lamps.fromArray(strips).lerp(new THREE.Vector3(level, level, level), 0.6);
    (tubePower.value as THREE.Vector3).fromArray(total((mood) => mood.tube)).multiplyScalar(TUBE_SCALE);
    (stripsPower.value as THREE.Vector3).fromArray(strips).multiplyScalar(STRIPS_SCALE);
    this.yard.fromArray(total((mood) => mood.yard));
    run(this.skyMixer, this.sky, (mood) => mood.skyPower);
    run(this.lightMixer, this.light, (mood) => mood.daylight * mood.scale);
    if (this.reflections) run(this.reflections.mixer, this.reflections.mixed, () => 1);
    renderer.setRenderTarget(before);
  }

  dispose() {
    for (const quad of [this.skyMixer, this.lightMixer, this.reflections?.mixer]) { quad?.dispose(); (quad?.material as THREE.Material | undefined)?.dispose(); }
    for (const target of [this.sky, this.light, this.reflections?.mixed, ...this.reflections?.photos ?? []]) target?.dispose();
  }
}
