import * as THREE from 'three';
import floorTexture from './assets/floor.webp';
import wall from './assets/wall.webp';
import yardTexture from './assets/yard.webp';
import type { Moods } from './moods';

// A garagem do lobby. A luz nas paredes e no chão já vem calculada
// (`moods.ts`), e por isso não custa nada na hora de desenhar. Medidas em metros; o carro fica na origem.

type Vec = readonly [number, number, number];
/** Canto, largura e altura de cada plano, e onde está a luz dele na imagem (x, y, largura e altura em pontos). */
interface Plane { corner: Vec; across: Vec; up: Vec; light: readonly [number, number, number, number]; texture?: Vec }

const PLANES: Record<string, Plane> = {
  back: { corner: [-9, 0, -7], across: [12.6, 0, 0], up: [0, 6.3, 0], light: [512, 0, 512, 256] },
  // Acima da porta: a textura continua a da parede do fundo.
  lintel: { corner: [3.6, 3.6, -7], across: [5.4, 0, 0], up: [0, 2.7, 0], light: [512, 256, 256, 128], texture: [12.6, 3.6, 0] },
  left: { corner: [-9, 0, 11], across: [0, 0, -18], up: [0, 6.3, 0], light: [768, 256, 256, 128] },
  right: { corner: [9, 0, -7.7], across: [0, 0, 18.7], up: [0, 6.3, 0], light: [512, 384, 256, 128] },
  ceiling: { corner: [-9, 6.3, -7], across: [18, 0, 0], up: [0, 0, 18], light: [0, 512, 256, 256] },
  jamb: { corner: [3.6, 0, -7], across: [0, 0, -0.7], up: [0, 3.6, 0], light: [256, 512, 64, 256] },
  soffit: { corner: [3.6, 3.6, -7], across: [0, 0, -0.7], up: [5.4, 0, 0], light: [320, 512, 64, 256] },
};
const LIGHT_SIZE = [1024, 768] as const;
/** O céu, lá atrás: canto e tamanho. */
const SKY = { x: 8, y: -2, z: -42, width: 42, height: 20 };
/** Lado de cada bloco de concreto, com quatro placas. */
const PANEL = 3.6;

/** Luminárias fora do quadro: só aparecem no reflexo do carro. */
const LAMPS: { corner: Vec; across: Vec; up: Vec; colour: Vec; power: number }[] = [
  { corner: [-5.5, 5.6, 3.2], across: [0, 0, -0.34], up: [10.5, 0, 0], colour: [1, 0.95, 0.88], power: 6 },
  { corner: [-5.5, 3.4, 7.4], across: [0, 1.1, -0.7], up: [10.5, 0, 0], colour: [1, 0.95, 0.88], power: 6 },
  { corner: [-8.6, 1, 7], across: [0, 0, -4], up: [0, 2.4, 0], colour: [0.8, 0.88, 1], power: 3.2 },
  { corner: [-5, 1.2, 9.5], across: [9, 0, 0], up: [0, 1.6, 0], colour: [0.9, 0.94, 1], power: 1 },
];

function quad(corner: Vec, across: Vec, up: Vec) {
  const at = (u: number, v: number) => corner.map((value, i) => value + across[i] * u + up[i] * v);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([...at(0, 0), ...at(1, 0), ...at(1, 1), ...at(0, 1)], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

const FLOOR = { width: 18, depth: 18, z: 2 };
/** Chão de concreto polido. Com `MIRROR`, reflete a cena de verdade; sem, só a parede do fundo e a porta, por conta. */
const FLOOR_FRAGMENT = /* glsl */`
uniform sampler2D light, surface, sky;
varying vec2 vUv;
varying vec3 vWorld;
#ifdef MIRROR
uniform sampler2D tDiffuse;
varying vec4 vMirror;
#endif
vec3 lightAt(vec2 texel, float blur) {
  return textureLod(light, vec2(texel.x / ${LIGHT_SIZE[0].toFixed(1)}, 1.0 - texel.y / ${LIGHT_SIZE[1].toFixed(1)}), blur).rgb;
}
void main() {
  vec2 large = texture2D(surface, vWorld.xz / 5.3).rg, small = texture2D(surface, vWorld.zx / 1.7 + 0.3).rg;
  float rough = clamp(large.g * 0.75 + small.g * 0.25, 0.0, 1.0);
  vec2 edge = abs(fract(vWorld.xz / 3.6 + vec2(0.5, 0.31)) - 0.5) * 3.6;
  float soft = fwidth(vWorld.z) * 0.8 + 0.004;
  float joint = (1.0 - smoothstep(0.006, 0.006 + soft, min(edge.x, edge.y))) * 0.006 / (0.006 + soft * 0.35);
  vec3 toEye = normalize(cameraPosition - vWorld);
  float fresnel = 0.045 + 0.75 * pow(1.0 - clamp(toEye.y, 0.0, 1.0), 5.5);
  vec3 seen = vec3(0.0);
#ifdef MIRROR
  vec2 place = vMirror.xy / vMirror.w;
  float blur = 1.2 * (0.35 + rough * 1.5), total = 0.0;
  for (int i = -3; i <= 3; i++) {
    float weight = exp(-float(i * i) / 5.0), shift = float(i) * exp2(blur) * 0.0011;
    seen += weight * textureLod(tDiffuse, place + vec2(0.0, shift * 1.7), blur).rgb;
    seen += weight * 0.6 * textureLod(tDiffuse, place + vec2(shift * 0.45, shift), blur).rgb;
    total += weight * 1.6;
  }
  seen /= total;
#else
  // Onde o raio refletido encontra o plano da parede do fundo.
  vec3 ray = vec3(-toEye.x, toEye.y, -toEye.z);
  if (ray.z < -0.01) {
    vec3 hit = vWorld + ray * ((-7.0 - vWorld.z) / ray.z);
    float spread = 0.05 + 0.05 * length(hit - vWorld);
    vec3 outside = textureLod(sky, clamp(vec2((hit.x + ray.x / -ray.z * 35.0 - ${SKY.x.toFixed(1)}) / ${SKY.width.toFixed(1)}, (hit.y + ray.y / -ray.z * 35.0 - ${SKY.y.toFixed(1)}) / ${SKY.height.toFixed(1)}), 0.0, 1.0), 4.0).rgb;
    vec3 concrete = lightAt(vec2(512.0 + clamp((hit.x + 9.0) / 12.6, 0.01, 0.99) * 512.0, (1.0 - clamp(hit.y / 6.3, 0.01, 0.99)) * 256.0), 2.0) * 0.17;
    float door = smoothstep(3.6 - spread, 3.6 + spread, hit.x) * (1.0 - smoothstep(3.6 - spread, 3.6 + spread, hit.y));
    seen = mix(concrete, outside, door);
  }
#endif
  // vUv.y cresce para o fundo; na imagem da luz o fundo está em cima.
  vec3 lit = lightAt(vec2(0.5 + vUv.x * 511.0, 0.5 + (1.0 - vUv.y) * 511.0), 0.0) * mix(large.r, small.r, 0.4) * (1.0 - joint * 0.75);
  gl_FragColor = vec4(lit + seen * fresnel * (1.15 - rough * 0.75) * (1.0 - joint * 0.8), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface RoomTextures { light: THREE.Texture; sky: THREE.Texture; wall: THREE.Texture; surface: THREE.Texture; yard: THREE.Texture }

export async function loadRoom(anisotropy: number, moods: Moods): Promise<RoomTextures> {
  const loader = new THREE.TextureLoader();
  const [wallMap, surface, yard] = await Promise.all([wall, floorTexture, yardTexture].map((url) => loader.loadAsync(url)));
  for (const texture of [wallMap, yard]) texture.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [wallMap, surface, yard]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = anisotropy;
  }
  return { light: moods.lightTexture, sky: moods.skyTexture, wall: wallMap, surface, yard };
}

/** `yardLight`: a cor da luz lá fora, que muda com o clima. */
export function buildRoom({ light: lightMap, wall: wallMap, sky, yard: yardMap }: RoomTextures, yardLight: THREE.Color) {
  const room = new THREE.Group();
  lightMap.channel = 1;
  const concrete = new THREE.MeshBasicMaterial({ map: wallMap, lightMap, lightMapIntensity: Math.PI, side: THREE.DoubleSide });
  for (const { corner, across, up, light: [x, y, w, h], texture = [0, 0, 0] } of Object.values(PLANES)) {
    const geometry = quad(corner, across, up), width = Math.hypot(...across) / PANEL, height = Math.hypot(...up) / PANEL;
    const left = texture[0] / PANEL, bottom = texture[1] / PANEL;
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([left, bottom, left + width, bottom, left + width, bottom + height, left, bottom + height], 2));
    // Meio ponto para dentro, para a luz de um plano não vazar no vizinho.
    const x0 = (x + 0.5) / LIGHT_SIZE[0], x1 = (x + w - 0.5) / LIGHT_SIZE[0], y0 = 1 - (y + h - 0.5) / LIGHT_SIZE[1], y1 = 1 - (y + 0.5) / LIGHT_SIZE[1];
    geometry.setAttribute('uv1', new THREE.Float32BufferAttribute([x0, y0, x1, y0, x1, y1, x0, y1], 2));
    room.add(new THREE.Mesh(geometry, concrete));
  }
  const outside = new THREE.Mesh(quad([SKY.x, SKY.y, SKY.z], [SKY.width, 0, 0], [0, SKY.height, 0]), new THREE.MeshBasicMaterial({ map: sky }));
  const ground = new THREE.MeshBasicMaterial({ map: yardMap });
  ground.color = yardLight;
  const yard = new THREE.Mesh(quad([SKY.x - 6, -0.01, -7.05], [SKY.width, 0, 0], [0, 0, SKY.z + 7.05]), ground);
  room.add(outside, yard);
  return room;
}

/** Só para a foto do ambiente que o carro reflete; `tint` as deixa na luz de cada clima. */
export function buildLamps() {
  const lamps = new THREE.Group();
  for (const { corner, across, up, colour, power } of LAMPS) {
    lamps.add(new THREE.Mesh(quad(corner, across, up), new THREE.MeshBasicMaterial({ color: new THREE.Color(...colour).multiplyScalar(power), side: THREE.DoubleSide })));
  }
  const base = LAMPS.map(({ colour, power }) => new THREE.Vector3(...colour).multiplyScalar(power));
  const tint = (by: THREE.Vector3) => lamps.children.forEach((lamp, i) => {
    ((lamp as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setFromVector3(base[i].clone().multiply(by));
  });
  return { lamps, tint };
}

export const floorGeometry = () => new THREE.PlaneGeometry(FLOOR.width, FLOOR.depth);

export function placeFloor(floor: THREE.Object3D) {
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = FLOOR.z;
}

/** O mesmo chão serve ao espelho do three.js (`Reflector`), que preenche `tDiffuse` e `textureMatrix`. */
export function floorShader(textures: RoomTextures, mirror: boolean) {
  const kind = mirror ? '#define MIRROR\n' : '';
  return {
    name: 'LobbyFloor',
    uniforms: {
      // O `Reflector` não sabe copiar estas imagens; com espelho, quem as põe é o `Lobby`.
      light: { value: mirror ? null : textures.light }, surface: { value: mirror ? null : textures.surface }, sky: { value: mirror ? null : textures.sky },
      ...(mirror ? { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } } : {}),
    },
    vertexShader: kind + /* glsl */`varying vec2 vUv; varying vec3 vWorld;
      #ifdef MIRROR
      uniform mat4 textureMatrix; varying vec4 vMirror;
      #endif
      void main() {
        vUv = uv; vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        #ifdef MIRROR
        vMirror = textureMatrix * vec4(position, 1.0);
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: kind + FLOOR_FRAGMENT,
  };
}
