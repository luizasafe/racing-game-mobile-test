import * as THREE from 'three';
import plateImage from './assets/showroom.webp';
import skyImage from './assets/showroom-sky.webp';

// O fundo do lobby: uma imagem da garagem com a pista lá fora, que cobre a tela.
// O céu e a cor geral mudam com o modo marcado.

/** Medidas da imagem: tamanho, linha do horizonte e distância focal que casam com o palco. */
export const PLATE = { width: 2000, height: 1125, horizon: 545, focal: 2298, cropTop: 140, contact: 870 };

interface Grade {
  /** Céu no alto e junto do horizonte; `sky` é quanto ele substitui o da imagem. */
  top: number; low: number; sky: number;
  /** Multiplica a imagem toda. */
  tint: [number, number, number];
}

/** Na ordem dos modos do menu inicial: Correr, Carreira, Volta rápida e Amigos. */
const GRADES: readonly Grade[] = [
  { top: 0x2b5d9c, low: 0xf2a86a, sky: 0.9, tint: [1.22, 1.16, 1.08] },
  { top: 0x000000, low: 0x000000, sky: 0, tint: [1, 1, 1] },
  { top: 0x3f7390, low: 0xd8c3c6, sky: 0.85, tint: [1.02, 1.14, 1.22] },
  { top: 0x3a2668, low: 0xe0628a, sky: 0.9, tint: [1.16, 0.98, 1.2] },
];

export class Backdrop {
  readonly object: THREE.Mesh;
  private readonly uniforms;

  private constructor(private readonly plate: THREE.Texture, private readonly mask: THREE.Texture) {
    this.uniforms = {
      plate: { value: plate }, mask: { value: mask },
      crop: { value: new THREE.Vector4(1, 1, 0, 0) },
      top: { value: new THREE.Color() }, low: { value: new THREE.Color() },
      sky: { value: 0 }, tint: { value: new THREE.Vector3(1, 1, 1) },
    };
    this.object = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false,
      vertexShader: `uniform vec4 crop; varying vec2 vUv;
        void main() { vUv = uv * crop.xy + crop.zw; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `uniform sampler2D plate, mask; uniform vec3 top, low, tint; uniform float sky; varying vec2 vUv;
        void main() {
          vec3 colour = texture2D(plate, vUv).rgb;
          float open = texture2D(mask, vUv).r * sky;
          vec3 air = mix(low, top, smoothstep(0.5, 0.78, vUv.y));
          colour = mix(colour, air + colour * 0.6, open) * tint;
          gl_FragColor = vec4(colour, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.object.frustumCulled = false;
    this.object.renderOrder = -10;
  }

  static async load(anisotropy: number) {
    const loader = new THREE.TextureLoader();
    const [plate, mask] = await Promise.all([loader.loadAsync(plateImage), loader.loadAsync(skyImage)]);
    plate.colorSpace = THREE.SRGBColorSpace;
    plate.anisotropy = anisotropy;
    return new Backdrop(plate, mask);
  }

  /** `mode` quebrado mistura os dois vizinhos. */
  setMode(mode: number) {
    const at = THREE.MathUtils.clamp(mode, 0, GRADES.length - 1);
    const i = Math.min(Math.floor(at), GRADES.length - 2), share = at - i;
    const a = GRADES[i], b = GRADES[i + 1], { top, low, sky, tint } = this.uniforms;
    // Sem céu próprio, a cor é a do vizinho: a troca não passa pelo preto.
    top.value.set(a.sky ? a.top : b.top).lerp(new THREE.Color(b.sky ? b.top : a.top), share);
    low.value.set(a.sky ? a.low : b.low).lerp(new THREE.Color(b.sky ? b.low : a.low), share);
    sky.value = THREE.MathUtils.lerp(a.sky, b.sky, share);
    tint.value.fromArray(a.tint).lerp(new THREE.Vector3().fromArray(b.tint), share);
  }

  /** Parte da imagem que aparece: largura e altura em fração, e o canto de baixo. */
  crop(width: number, height: number, left: number, bottom: number) {
    this.uniforms.crop.value.set(width, height, left, bottom);
  }

  dispose() {
    this.plate.dispose();
    this.mask.dispose();
  }
}
