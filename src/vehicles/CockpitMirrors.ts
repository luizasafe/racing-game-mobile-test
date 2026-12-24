import * as THREE from 'three';
import { ONLY_IN_MIRRORS, OWN_BODY } from '../graphics/layers';
import { box, CABIN_SHIFT, merge, tint } from './carShape';
import { TEAM } from './gt3Livery';

interface MirrorSpec {
  /** Centro do vidro, no carro. */
  place: readonly [x: number, y: number, z: number];
  width: number;
  height: number;
  /** Giro do vidro em direção ao piloto. */
  turn: number;
  /** De onde e para onde ele olha: posição, desvio para fora, inclinação e abertura vertical em graus. */
  eye: readonly [x: number, y: number, z: number];
  outward: number;
  pitch: number;
  fov: number;
  side: -1 | 0 | 1;
}

const MIRRORS: readonly MirrorSpec[] = [
  // O do meio enxerga por cima do teto, como a câmera traseira dos GT3 atuais.
  {
    place: [0.0, 1.17, -0.33 + CABIN_SHIFT], width: 0.3, height: 0.074, turn: -0.32,
    eye: [0, 1.56, 1.0], outward: 0, pitch: -0.045, fov: 17, side: 0,
  },
  {
    place: [-0.985, 0.99, -0.55 + CABIN_SHIFT], width: 0.23, height: 0.128, turn: 0.35,
    eye: [-1.0, 1.0, -0.3], outward: 0.22, pitch: -0.05, fov: 26, side: -1,
  },
  // O da direita fica mais à frente do que visto de fora: no lugar real ele sairia da tela.
  {
    place: [0.87, 1.02, -1.23 + CABIN_SHIFT], width: 0.29, height: 0.16, turn: -0.35,
    eye: [1.0, 1.0, -0.3], outward: 0.22, pitch: -0.05, fov: 26, side: 1,
  },
];
/**
 * Vista única para trás, larga o bastante para os três: de onde ela sai, o quanto
 * inclina, metade da largura e da altura que cobre a 1 m de distância, e o alcance.
 */
const REAR_VIEW = { eye: [0, 1.35, -0.1], pitch: -0.05, across: 0.74, up: 0.25, far: 320 } as const;
/** Largura, em pontos, da imagem do próprio carro sobreposta em cada espelho. */
const BODY_WIDTH = 256;
/** Intervalo mínimo entre desenhos, em ms: numa tela de 144 Hz, cerca de 70 por segundo; no aperto, 40. */
const PACE = { normal: 12, economy: 23 };

/** Direção de uma vista para trás, presa ao carro. */
const facing = (pitch: number, yaw: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, Math.PI + yaw, 0, 'YXZ'));

function rounded(width: number, height: number, radius: number) {
  const x = width / 2, y = height / 2, shape = new THREE.Shape();
  shape.moveTo(-x + radius, -y);
  shape.lineTo(x - radius, -y); shape.quadraticCurveTo(x, -y, x, -y + radius);
  shape.lineTo(x, y - radius); shape.quadraticCurveTo(x, y, x - radius, y);
  shape.lineTo(-x + radius, y); shape.quadraticCurveTo(-x, y, -x, y - radius);
  shape.lineTo(-x, -y + radius); shape.quadraticCurveTo(-x, -y, -x + radius, -y);
  return shape;
}

function glassGeometry({ width, height }: MirrorSpec) {
  const geometry = new THREE.ShapeGeometry(rounded(width, height, height * 0.24), 6);
  const { position, uv } = geometry.attributes;
  // No espelho, esquerda e direita trocam de lado.
  for (let i = 0; i < position.count; i++) uv.setXY(i, 0.5 - position.getX(i) / width, position.getY(i) / height + 0.5);
  return geometry;
}

/** Caixas e hastes, vistas de dentro do carro. */
function housings() {
  return merge(MIRRORS.flatMap(({ place, width, height, turn, side }) => {
    const pose = new THREE.Matrix4().makeRotationY(turn).setPosition(...place);
    const rim = new THREE.ExtrudeGeometry(rounded(width + 0.014, height + 0.014, height * 0.26), {
      depth: 0.012, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 6,
    }).translate(0, 0, -0.0175);
    const parts = [tint(rim, 0x08090b)];
    if (side) {
      const pod = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI), { position } = pod.attributes;
      const soft = (value: number) => Math.sign(value) * Math.abs(value) ** 0.62;
      for (let i = 0; i < position.count; i++) {
        position.setXYZ(i, soft(position.getX(i)) * (width / 2 + 0.018), soft(position.getY(i)) * (height / 2 + 0.018), -0.02 + Math.min(0, soft(position.getZ(i))) * 0.08);
      }
      pod.computeVertexNormals();
      parts.push(tint(pod, TEAM.base), tint(box(0.03, 0.12, 0.05, -side * width * 0.3, -height / 2 - 0.05, -0.05, 0, 0, side * 0.35), 0x15171b));
    } else {
      parts.push(tint(box(width * 0.96, height * 0.9, 0.022, 0, 0, -0.026), 0x0c0d10), tint(box(0.02, 0.09, 0.014, 0, height / 2 + 0.03, -0.034, -0.3), 0x15171b));
    }
    return parts.map((part) => part.applyMatrix4(pose));
  }));
}

function mirrorTarget(width: number, height: number) {
  const target = new THREE.WebGLRenderTarget(Math.round(width), Math.round(height), { samples: 4 });
  // A imagem já sai com o tom e a cor da tela, pelos mesmos shaders da cena: assim o
  // three.js não troca o programa de cada material duas vezes por quadro.
  target.texture.colorSpace = THREE.SRGBColorSpace;
  target.texture.internalFormat = 'RGBA8';
  (target as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
  return target;
}

const GLASS_VERTEX = /* glsl */`
  uniform mat3 toRearView; uniform vec2 reach;
  varying vec2 vUv; varying vec3 vRay;
  void main() {
    vUv = uv;
    vRay = toRearView * vec3((uv - 0.5) * 2.0 * reach, -1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const GLASS_FRAGMENT = /* glsl */`
  uniform sampler2D rear, body; uniform vec2 rearReach;
  varying vec2 vUv; varying vec3 vRay;
  void main() {
    vec4 own = texture2D(body, vUv);
    vec3 colour = texture2D(rear, vRay.xy / -vRay.z / rearReach * 0.5 + 0.5).rgb * (1.0 - own.a) + own.rgb;
    vec2 edge = abs(vUv - 0.5) * 2.0;
    colour *= vec3(0.93, 0.96, 0.98) * (1.0 - 0.35 * smoothstep(0.78, 1.0, max(edge.x, edge.y)));
    gl_FragColor = vec4(colour, 1.0);
  }`;

/**
 * Os três retrovisores de dentro do carro. A pista atrás é desenhada uma vez só, numa
 * imagem larga e pequena, e cada espelho recorta a sua parte: os três se atualizam
 * juntos pelo preço de um. A lateral e a asa do próprio carro não se mexem em relação
 * ao espelho; ficam em imagens à parte, renovadas uma por vez para acompanhar a luz.
 */
export class CockpitMirrors {
  readonly object = new THREE.Group();
  private readonly rear: THREE.WebGLRenderTarget;
  private readonly rearCamera: THREE.PerspectiveCamera;
  private readonly rearTurn = facing(REAR_VIEW.pitch, 0);
  private readonly bodies: Array<{ eye: MirrorSpec['eye']; turn: THREE.Quaternion; camera: THREE.PerspectiveCamera; target: THREE.WebGLRenderTarget }>;
  private readonly clearColor = new THREE.Color();
  private next = 0;
  private drawn = 0;
  private last = 0;

  constructor(trim: THREE.Material) {
    this.object.add(new THREE.Mesh(housings(), trim));
    const { across, up, far } = REAR_VIEW, aspect = across / up;
    this.rear = mirrorTarget(1, 1);
    this.rearCamera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(up)), aspect, 0.2, far);
    this.rearCamera.layers.enable(ONLY_IN_MIRRORS);

    this.bodies = MIRRORS.map((spec) => {
      const { width, height, fov, eye } = spec, tall = Math.tan(THREE.MathUtils.degToRad(fov / 2));
      const turn = facing(spec.pitch, spec.side * spec.outward);
      const target = mirrorTarget(BODY_WIDTH, BODY_WIDTH * height / width);
      const toRearView = new THREE.Matrix4().makeRotationFromQuaternion(this.rearTurn.clone().invert().multiply(turn));
      const glass = new THREE.Mesh(glassGeometry(spec), new THREE.ShaderMaterial({
        uniforms: {
          rear: { value: this.rear.texture }, body: { value: target.texture },
          rearReach: { value: new THREE.Vector2(across, up) },
          reach: { value: new THREE.Vector2(tall * width / height, tall) },
          toRearView: { value: new THREE.Matrix3().setFromMatrix4(toRearView) },
        },
        vertexShader: GLASS_VERTEX, fragmentShader: GLASS_FRAGMENT,
      }));
      glass.position.set(...spec.place);
      glass.rotation.y = spec.turn;
      this.object.add(glass);
      const camera = new THREE.PerspectiveCamera(fov, width / height, 0.2, 10);
      camera.layers.set(OWN_BODY);
      return { eye, turn, camera, target };
    });
  }

  /** Redesenha os retrovisores. `car` já está na posição deste quadro; `width` é a largura da imagem, em pontos. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, car: THREE.Object3D, width: number, economy: boolean) {
    if (this.rear.width !== width) {
      this.rear.setSize(width, Math.round(width * REAR_VIEW.up / REAR_VIEW.across));
      this.drawn = 0;
    }
    const now = performance.now();
    // No começo saem todas as imagens, para nenhum espelho aparecer vazio.
    const all = this.drawn < 2;
    if (!all && now - this.last < (economy ? PACE.economy : PACE.normal)) return;
    this.last = now;
    const { shadowMap } = renderer, shadows = shadowMap.autoUpdate;
    // Aproveita a sombra já calculada para a câmera principal.
    shadowMap.autoUpdate = false;
    const shoot = (camera: THREE.Camera, eye: MirrorSpec['eye'], turn: THREE.Quaternion, target: THREE.WebGLRenderTarget) => {
      camera.position.set(...eye).applyQuaternion(car.quaternion).add(car.position);
      camera.quaternion.copy(car.quaternion).multiply(turn);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    };
    shoot(this.rearCamera, REAR_VIEW.eye, this.rearTurn, this.rear);

    // Fundo transparente: só o carro cobre a pista.
    renderer.getClearColor(this.clearColor);
    const clearAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    this.next = (this.next + 1) % this.bodies.length;
    this.bodies.forEach(({ eye, turn, camera, target }, index) => {
      if (all || index === this.next) shoot(camera, eye, turn, target);
    });
    renderer.setClearColor(this.clearColor, clearAlpha);

    this.drawn++;
    renderer.setRenderTarget(null);
    shadowMap.autoUpdate = shadows;
  }

  dispose() {
    this.rear.dispose();
    this.bodies.forEach(({ target }) => target.dispose());
  }
}
