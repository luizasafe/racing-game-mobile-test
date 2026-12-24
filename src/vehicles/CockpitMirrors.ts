import * as THREE from 'three';
import { ONLY_IN_MIRRORS } from '../graphics/layers';
import { QUALITY } from '../graphics/quality';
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
    eye: [-1.0, 1.0, -0.3], outward: 0.16, pitch: -0.05, fov: 26, side: -1,
  },
  // O da direita fica mais à frente do que visto de fora: no lugar real ele sairia da tela.
  {
    place: [0.87, 1.02, -1.23 + CABIN_SHIFT], width: 0.29, height: 0.16, turn: -0.35,
    eye: [1.0, 1.0, -0.3], outward: 0.16, pitch: -0.05, fov: 26, side: 1,
  },
];
/** Até onde eles enxergam, em metros. */
const FAR = 320;
/** Intervalo mínimo entre desenhos, em ms: numa tela de 144 Hz, um quadro sim e outro não. */
const PACE = { normal: 12, economy: 25 };
/** Com um por vez, o do meio é redesenhado duas vezes mais que os de fora. */
const TURNS = [0, 1, 0, 2];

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

/**
 * Os três retrovisores de dentro do carro. Cada um redesenha a pista vista de trás
 * numa imagem pequena; eles se revezam, um por vez.
 */
export class CockpitMirrors {
  readonly object = new THREE.Group();
  private readonly views: Array<{ spec: MirrorSpec; camera: THREE.PerspectiveCamera; target: THREE.WebGLRenderTarget }>;
  private readonly turn = new THREE.Quaternion();
  private readonly look = new THREE.Euler(0, 0, 0, 'YXZ');
  private next = 0;
  private drawn = 0;
  private last = 0;

  constructor(trim: THREE.Material) {
    this.object.add(new THREE.Mesh(housings(), trim));
    this.views = MIRRORS.map((spec) => {
      const density = QUALITY.mirrorDensity;
      const target = new THREE.WebGLRenderTarget(Math.round(spec.width * density), Math.round(spec.height * density), { samples: 4 });
      // A imagem já sai com o tom e a cor da tela, pelos mesmos shaders da cena: assim o
      // three.js não troca o programa de cada material duas vezes por quadro.
      target.texture.colorSpace = THREE.SRGBColorSpace;
      target.texture.internalFormat = 'RGBA8';
      (target as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
      const glass = new THREE.Mesh(glassGeometry(spec), new THREE.ShaderMaterial({
        uniforms: { map: { value: target.texture } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */`uniform sampler2D map; varying vec2 vUv;
          void main() {
            vec2 edge = abs(vUv - 0.5) * 2.0;
            float shade = 1.0 - 0.35 * smoothstep(0.78, 1.0, max(edge.x, edge.y));
            gl_FragColor = vec4(texture2D(map, vUv).rgb * vec3(0.93, 0.96, 0.98) * shade, 1.0);
          }`,
      }));
      glass.position.set(...spec.place);
      glass.rotation.y = spec.turn;
      this.object.add(glass);
      const camera = new THREE.PerspectiveCamera(spec.fov, spec.width / spec.height, 0.2, FAR);
      camera.layers.enable(ONLY_IN_MIRRORS);
      return { spec, camera, target };
    });
  }

  /** Redesenha os retrovisores da vez. `car` já está na posição deste quadro. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, car: THREE.Object3D, economy: boolean) {
    const now = performance.now();
    // Na primeira vez saem os três, para nenhum aparecer vazio.
    const all = this.drawn < 2;
    if (!all && now - this.last < (economy ? PACE.economy : PACE.normal)) return;
    this.last = now;
    const { shadowMap } = renderer, shadows = shadowMap.autoUpdate;
    // Aproveita a sombra já calculada para a câmera principal.
    shadowMap.autoUpdate = false;
    for (const index of all ? [0, 1, 2] : [TURNS[this.next = (this.next + 1) % TURNS.length]]) {
      const { spec, camera, target } = this.views[index];
      camera.position.set(...spec.eye).applyQuaternion(car.quaternion).add(car.position);
      this.look.set(spec.pitch, Math.PI + spec.side * spec.outward, 0);
      camera.quaternion.copy(car.quaternion).multiply(this.turn.setFromEuler(this.look));
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    }
    this.drawn++;
    renderer.setRenderTarget(null);
    shadowMap.autoUpdate = shadows;
  }

  dispose() {
    this.views.forEach(({ target }) => target.dispose());
  }
}
