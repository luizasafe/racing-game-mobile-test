import * as THREE from 'three';
import { INTERLAGOS_CENTERLINE } from '../tracks/interlagosData';

// A luminária do lobby: um tubo de luz com o desenho da pista, pendurado e
// inclinado atrás do carro. O trecho laranja marca o modo escolhido.

/** Giro que deixa o traçado deitado, em graus, e onde ele fica pendurado. */
const TURN = 102, WIDTH = 7.7, TILT = 38 * Math.PI / 180;
const CENTRE = new THREE.Vector3(-0.1, 3, -3.4);
/** Trecho do primeiro modo, e quanto cada modo seguinte anda na volta (1 é a volta inteira). */
const FIRST = 0.9, LENGTH = 0.17, STEP = 0.255;

function trackCurve() {
  const turn = TURN * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
  const points = INTERLAGOS_CENTERLINE.trim().split(/\s+/).filter((_, i) => i % 3 === 0).map((entry) => {
    const [x, y] = entry.split(',').map(Number);
    return new THREE.Vector2(x * cos - y * sin, x * sin + y * cos);
  });
  const bounds = new THREE.Box2().setFromPoints(points), centre = bounds.getCenter(new THREE.Vector2());
  const scale = WIDTH / bounds.getSize(new THREE.Vector2()).x;
  return new THREE.CatmullRomCurve3(points.map((point) => {
    const x = (point.x - centre.x) * scale, y = (point.y - centre.y) * scale;
    return new THREE.Vector3(x, y * Math.sin(TILT), -y * Math.cos(TILT)).add(CENTRE);
  }), true);
}

const LIGHT = /* glsl */`
uniform float start, span;
uniform vec3 white, orange;
varying vec2 vUv;
vec3 lightColor() {
  float along = fract(vUv.x - start), soft = 0.002;
  float lit = smoothstep(0.0, soft, along) * (1.0 - smoothstep(span, span + soft, along));
  return mix(white, orange, lit);
}`;

export class TrackLight {
  readonly object = new THREE.Group();
  private readonly uniforms = {
    start: { value: FIRST }, span: { value: LENGTH },
    white: { value: new THREE.Color(0.8, 0.9, 1) }, orange: { value: new THREE.Color(1, 0.2, 0.02) },
    power: { value: 1 }, glow: { value: 1 },
  };
  private readonly halo: THREE.Mesh;

  constructor() {
    const curve = trackCurve(), tube = (radius: number, sides: number) => new THREE.TubeGeometry(curve, 700, radius, sides, true);
    const frame = new THREE.Mesh(tube(0.075, 6), new THREE.MeshBasicMaterial({ color: 0x050506 }));
    frame.position.z = -0.1;
    const light = new THREE.Mesh(tube(0.036, 7), new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${LIGHT}
        uniform float power;
        void main() {
          gl_FragColor = vec4(lightColor() * power * 5.0, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    // Brilho em volta do tubo: um tubo largo que some nas bordas, bem mais leve que um filtro na tela.
    this.halo = new THREE.Mesh(tube(0.26, 16), new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; varying vec3 vNormal, vToEye;
        void main() {
          vUv = uv; vNormal = normalMatrix * normal;
          vec4 seen = modelViewMatrix * vec4(position, 1.0);
          vToEye = -seen.xyz; gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: `${LIGHT}
        uniform float glow; varying vec3 vNormal, vToEye;
        void main() {
          float facing = max(dot(normalize(vNormal), normalize(vToEye)), 0.0);
          // Já na escala da tela: assim a borda some de verdade.
          gl_FragColor = vec4(lightColor() * glow * (0.13 * facing * facing * facing + 0.3 * pow(facing + 0.0001, 11.0)), 1.0);
        }`,
    }));
    this.object.add(frame, light, this.halo);
  }

  /** `mode` pode ser quebrado, no meio do arrasto; `rush` estica o trecho enquanto ele corre. */
  setMode(mode: number, rush: number) {
    const { start, span } = this.uniforms;
    start.value = FIRST + mode * STEP - Math.max(0, rush) * 0.1;
    span.value = LENGTH + Math.abs(rush) * 0.1;
  }

  set glow(value: number) { this.uniforms.glow.value = value; }

  /** Pulse curto de brilho no trecho laranja. */
  pulse() {
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 700);
      const boost = Math.sin(t * Math.PI) * 1.8;
      this.uniforms.glow.value = 1 + boost;
      if (t < 1) requestAnimationFrame(tick);
      else this.uniforms.glow.value = 1;
    };
    requestAnimationFrame(tick);
  }

  /** Para o reflexo no carro, o tubo tem a força da luz de verdade, que a tela não mostraria. */
  forReflections(on: boolean) {
    this.uniforms.power.value = on ? 5.2 : 1;
    this.halo.visible = !on;
  }
}
