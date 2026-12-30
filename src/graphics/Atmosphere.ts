import * as THREE from 'three';
import { OWN_BODY } from './layers';

// Luz da manhã, da tarde ou da noite, com sol ou chuva: sol (ou lua), céu com
// nuvens, neblina e reflexos saem todos daqui, para combinarem entre si. O céu só
// é redesenhado quando o tempo ou o horário mudam.

/** Direção de onde vem o sol. */
export const SUN_DIRECTION = new THREE.Vector3(-0.66, 0.5, 0.42).normalize();
const FOG_SUN_COLOR = new THREE.Color('#ecd9bb');

export type TimeOfDay = 'morning' | 'afternoon' | 'night';

/** `haze`: distância em que a neblina toma cerca de 63% da cor. `glow`: quanto o sol a esquenta. */
const SKIES = {
  morning: {
    dry: { fog: '#c9d3dc', haze: 420, glow: 0.45, sun: 3.4, sunColor: 0xfff0e0, sky: 0xc4dcf8, ground: 0x6f7462, ambient: 2.3 },
    rain: { fog: '#959fa6', haze: 290, glow: 0, sun: 0.45, sunColor: 0xdfe8f0, sky: 0xc8d2dc, ground: 0x565b58, ambient: 2 },
  },
  afternoon: {
    dry: { fog: '#b9c6cf', haze: 540, glow: 0.8, sun: 4.6, sunColor: 0xffe2b8, sky: 0xbdd4f2, ground: 0x77745a, ambient: 2.1 },
    rain: { fog: '#8d969c', haze: 330, glow: 0, sun: 0.45, sunColor: 0xdfe8f0, sky: 0xc3ccd6, ground: 0x565b58, ambient: 2 },
  },
  // À noite a lua faz o papel do sol, fraca e sem sombra: a pista continua legível e o celular trabalha menos.
  night: {
    dry: { fog: '#131a2a', haze: 420, glow: 0, sun: 0.8, sunColor: 0x9fb8ff, sky: 0x8aa0d4, ground: 0x34373d, ambient: 1.35 },
    rain: { fog: '#121821', haze: 260, glow: 0, sun: 0.35, sunColor: 0x9fb0d0, sky: 0x7f90b4, ground: 0x2c3034, ambient: 1.25 },
  },
};
const HOURS: Record<TimeOfDay, number> = { morning: 0, afternoon: 1, night: 2 };

/** Área com sombra em volta do carro, em metros para cada lado, e o quanto ela avança. */
const SHADOW_REACH = 62;
const SHADOW_AHEAD = 40;

const glsl = (v: THREE.Vector3) => `vec3(${[v.x, v.y, v.z].map((n) => n.toFixed(5)).join(', ')})`;
const glslColor = (c: THREE.Color) => {
  const { r, g, b } = c.clone().convertLinearToSRGB();
  return glsl(new THREE.Vector3(r, g, b));
};

/**
 * Cor da neblina para uma direção: mais quente na direção do sol. O tempo muda
 * os valores, que viajam nos uniforms da neblina do three.js: `fogColor` é a cor
 * já em sRGB, `fogNear` o calor do sol e `fogFar` a distância.
 */
const HAZE = /* glsl */`
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
vec3 hazeColor(vec3 worldDirection) {
  float toSun = max(dot(worldDirection, ${glsl(SUN_DIRECTION)}), 0.0);
  return mix(fogColor, ${glslColor(FOG_SUN_COLOR)}, pow(toSun, 3.0) * fogNear);
}`;

/** Troca a neblina padrão do three.js pela neblina que segue o sol. Vale para todos os materiais. */
function installHaze() {
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogPosition;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogPosition = mvPosition.xyz;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vFogPosition;\n${HAZE}\n#endif`;
  THREE.ShaderChunk.fog_fragment = /* glsl */`#ifdef USE_FOG
    float hazeDistance = length(vFogPosition);
    vec3 hazeDirection = normalize((vec4(vFogPosition, 0.0) * viewMatrix).xyz);
    float hazeAmount = hazeDistance / fogFar;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor(hazeDirection), 1.0 - exp(-hazeAmount * hazeAmount));
  #endif`;
}

const SKY_FRAGMENT = /* glsl */`
varying vec2 vUv;
uniform bool forReflections;
uniform bool rain;
uniform int hour;
const vec3 SUN = ${glsl(SUN_DIRECTION)};

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0, amount = 0.5;
  for (int i = 0; i < 6; i++) { sum += noise(p) * amount; p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; amount *= 0.5; }
  return sum;
}
float cloud(vec2 p) {
  float shape = fbm(p + 0.35 * vec2(fbm(p * 1.7), fbm(p * 1.7 + 9.0)));
  return smoothstep(0.5, 0.74, shape);
}
void main() {
  float azimuth = (vUv.x - 0.5) * 6.2831853, elevation = (vUv.y - 0.5) * 3.1415927;
  vec3 direction = vec3(cos(elevation) * cos(azimuth), sin(elevation), cos(elevation) * sin(azimuth));
  float up = max(direction.y, 0.0), toSun = max(dot(direction, SUN), 0.0);

  vec3 color = mix(vec3(0.56, 0.74, 0.94), vec3(0.045, 0.17, 0.52), pow(up, 0.5));
  color += vec3(1.0, 0.72, 0.42) * (0.3 * pow(toSun, 6.0) + 0.55 * pow(toSun, 48.0));

  // Nuvens numa camada plana, iluminadas pelo lado do sol.
  vec2 place = direction.xz / (up + 0.16) * 1.15 + 3.1;
  float density = cloud(place);
  float lit = clamp(0.62 + 0.75 * (density - cloud(place + SUN.xz * 0.16)), 0.0, 1.0);
  vec3 cloudColor = mix(vec3(0.5, 0.57, 0.67), vec3(1.25, 1.16, 1.04), lit) + vec3(0.9, 0.6, 0.3) * pow(toSun, 12.0) * 0.5;
  color = mix(color, cloudColor, density * smoothstep(0.015, 0.16, up) * 0.9);
  if (rain) {
    // Céu fechado: nuvens baixas e pesadas, mais claras perto do horizonte.
    float heavy = fbm(place * 0.8), folds = fbm(place * 2.1 + heavy * 1.5);
    color = mix(vec3(0.3, 0.33, 0.37), vec3(0.62, 0.66, 0.7), smoothstep(0.28, 0.72, heavy * 0.65 + folds * 0.35));
    color = mix(vec3(0.42, 0.46, 0.49), color, smoothstep(0.0, 0.3, up)) * 0.8;
  }
  if (hour == 0 && !rain) {
    // Manhã: azul mais claro e um rosado perto do horizonte.
    color = mix(color, color * vec3(0.94, 1.02, 1.08) + 0.05, 0.8) + vec3(0.2, 0.08, 0.07) * (1.0 - smoothstep(0.0, 0.3, up));
  }
  if (hour != 2) color += rain ? vec3(0.0) : vec3(1.0, 0.85, 0.62) * (forReflections ? 3.0 : 9.0) * smoothstep(0.9985, 0.9996, toSun);
  else {
    // Noite: céu azul escuro, um clarão da cidade no horizonte, estrelas e a lua no lugar do sol.
    float glow = 1.0 - smoothstep(0.0, 0.35, up);
    color = mix(vec3(0.004, 0.008, 0.028), vec3(0.05, 0.055, 0.085), glow * glow) * (rain ? 1.3 : 1.0);
    if (!rain) {
      color += vec3(0.02, 0.025, 0.04) * density * smoothstep(0.015, 0.16, up);
      vec2 cell = vec2(azimuth * 160.0, elevation * 160.0);
      float star = step(0.992, hash(floor(cell))) * smoothstep(0.35, 0.1, length(fract(cell) - 0.5));
      color += vec3(0.6) * star * smoothstep(0.08, 0.3, up) * (1.0 - density);
      color += vec3(0.85, 0.9, 1.0) * (1.6 * smoothstep(0.99975, 0.99985, toSun) + 0.06 * pow(toSun, 300.0));
    } else color += vec3(0.012, 0.014, 0.02) * fbm(place * 0.8);
  }

  if (forReflections && direction.y < 0.03) {
    // Linha de árvores e chão: dão contorno ao reflexo na pintura.
    float trees = 0.016 + 0.03 * noise(vec2(azimuth * 9.0, 1.0)) + 0.012 * noise(vec2(azimuth * 40.0, 4.0));
    vec3 ground = mix(vec3(0.12, 0.15, 0.07), vec3(0.09, 0.09, 0.095), smoothstep(0.0, 0.25, -direction.y));
    color = mix(color, (direction.y > 0.0 ? vec3(0.04, 0.06, 0.03) : ground) * (hour == 2 ? 0.2 : 1.0), step(direction.y, trees));
  }
  gl_FragColor = vec4(color, 1.0);
}`;

const skyTarget = (width: number) => new THREE.WebGLRenderTarget(width, width / 2, {
  type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping,
});

function paintSky(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, forReflections: boolean, rain: boolean, hour: TimeOfDay) {
  const material = new THREE.ShaderMaterial({
    uniforms: { forReflections: { value: forReflections }, rain: { value: rain }, hour: { value: HOURS[hour] } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: SKY_FRAGMENT, depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(null);
  quad.geometry.dispose(); material.dispose();
}

function createDome(map: THREE.Texture, haze: Record<string, THREE.IUniform>) {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, ...haze },
    vertexShader: /* glsl */`varying vec3 vDirection;
      void main() { vDirection = position; // No fundo da profundidade: aparece mesmo quando a câmera enxerga menos longe que a cúpula.
        gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }`,
    fragmentShader: /* glsl */`varying vec3 vDirection; uniform sampler2D map;
      ${HAZE}
      void main() {
        vec3 direction = normalize(vDirection);
        vec2 place = vec2(atan(direction.z, direction.x) / 6.2831853 + 0.5, asin(clamp(direction.y, -1.0, 1.0)) / 3.1415927 + 0.5);
        gl_FragColor = vec4(textureLod(map, place, 0.0).rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // No horizonte o céu tem a cor exata da neblina, e o cenário some sem emenda.
        gl_FragColor.rgb = mix(hazeColor(direction), gl_FragColor.rgb, smoothstep(0.0, 0.13, direction.y));
      }`,
    side: THREE.BackSide, depthWrite: false,
  }));
  dome.frustumCulled = false;
  // Desenhado por último entre os opacos: só pinta os pontos que ficaram vazios.
  dome.renderOrder = 1;
  // A cúpula acompanha a câmera: parada na largada, saía do alcance de visão no resto da volta.
  dome.onBeforeRender = (_renderer, _scene, camera) => {
    dome.matrixWorld.copyPosition(camera.matrixWorld);
    dome.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, dome.matrixWorld);
  };
  return dome;
}

export class Atmosphere {
  /** Reflexo do céu, para pintura, vidros e asfalto. */
  readonly reflections: THREE.Texture;
  private readonly sun = new THREE.DirectionalLight();
  private readonly ambient = new THREE.HemisphereLight();
  private readonly fog = new THREE.Fog(0);
  /** Os mesmos valores da neblina, para a cúpula do céu. */
  private readonly haze = { fogColor: { value: this.fog.color }, fogNear: { value: 0 }, fogFar: { value: 1 } };
  private readonly sky = skyTarget(2048);
  private readonly reflectionTarget: THREE.WebGLRenderTarget;
  private readonly generator: THREE.PMREMGenerator;
  private readonly toLight = new THREE.Matrix4();
  private readonly fromLight = new THREE.Matrix4();
  private readonly focus = new THREE.Vector3();
  private rain = false;
  private hour: TimeOfDay = 'afternoon';
  private shadows = true;

  constructor(private readonly renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    installHaze();
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.82;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    this.generator = new THREE.PMREMGenerator(renderer);
    this.reflectionTarget = this.paint(false);
    this.reflections = this.reflectionTarget.texture;
    scene.fog = this.fog;
    // As mesmas luzes valem quando os retrovisores desenham só o próprio carro.
    for (const light of [this.ambient, this.sun]) light.layers.enable(OWN_BODY);
    scene.add(createDome(this.sky.texture, this.haze), this.ambient);
    this.light(false);

    const { sun } = this, { camera } = sun.shadow;
    this.setShadows(true, 2048);
    sun.shadow.bias = -0.0009;
    camera.left = camera.bottom = -SHADOW_REACH;
    camera.right = camera.top = SHADOW_REACH;
    camera.near = 10; camera.far = 330;
    scene.add(sun, sun.target);
    this.toLight.lookAt(SUN_DIRECTION, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).invert();
    this.fromLight.copy(this.toLight).invert();
  }

  /**
   * Muda o tempo. Céu e reflexos são redesenhados no lugar, então os materiais
   * não precisam saber. Com o céu fechado não há sombra de sol, e isso alivia o
   * aparelho para desenhar a chuva.
   */
  setSky(rain: boolean, hour: TimeOfDay) {
    this.rain = rain;
    this.hour = hour;
    this.paint(rain, this.reflectionTarget);
    this.light(rain);
  }

  /** Sombra de sol só de dia e com céu aberto. */
  private get sunny() {
    return !this.rain && this.hour !== 'night';
  }

  /** Liga ou desliga a sombra do sol e escolhe o tamanho do mapa dela, em pontos. */
  setShadows(on: boolean, size: number) {
    const { shadow } = this.sun;
    this.shadows = on;
    this.sun.castShadow = on && this.sunny;
    // Com pontos maiores, a superfície precisa de mais folga para não riscar a si mesma.
    shadow.normalBias = 0.06 * Math.max(1, 2048 / size);
    if (shadow.mapSize.x === size && on) return;
    shadow.mapSize.set(size, size);
    // O three.js cria outro mapa, do tamanho novo, quando voltar a precisar.
    shadow.map?.dispose();
    shadow.map = null;
  }

  private paint(rain: boolean, reuse?: THREE.WebGLRenderTarget) {
    const { renderer } = this, panorama = skyTarget(512);
    paintSky(renderer, this.sky, false, rain, this.hour);
    paintSky(renderer, panorama, true, rain, this.hour);
    panorama.texture.mapping = THREE.EquirectangularReflectionMapping;
    const reflections = this.generator.fromEquirectangular(panorama.texture, reuse);
    panorama.dispose();
    return reflections;
  }

  private light(rain: boolean) {
    const look = SKIES[this.hour][rain ? 'rain' : 'dry'], { sun, ambient, fog, haze } = this;
    sun.color.set(look.sunColor); sun.intensity = look.sun; sun.castShadow = this.shadows && this.sunny;
    ambient.color.set(look.sky); ambient.groundColor.set(look.ground); ambient.intensity = look.ambient;
    fog.color.set(look.fog).convertLinearToSRGB();
    haze.fogNear.value = fog.near = look.glow;
    haze.fogFar.value = fog.far = look.haze;
  }

  /** A sombra acompanha o carro, em passos do tamanho de um ponto do mapa, para não tremer. */
  follow(position: THREE.Vector3, rotation: THREE.Quaternion) {
    const step = (SHADOW_REACH * 2) / this.sun.shadow.mapSize.x, { focus, sun } = this;
    focus.set(0, 0, -SHADOW_AHEAD).applyQuaternion(rotation).setY(0).add(position).applyMatrix4(this.toLight);
    focus.set(Math.round(focus.x / step) * step, Math.round(focus.y / step) * step, focus.z).applyMatrix4(this.fromLight);
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(SUN_DIRECTION, 170);
  }

  dispose() {
    this.generator.dispose();
    this.sky.dispose();
    this.reflectionTarget.dispose();
    this.sun.dispose();
  }
}
