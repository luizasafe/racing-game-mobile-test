import * as THREE from 'three';
import { merge, tint, WHEEL_RADIUS, WHEEL_WIDTH } from './carShape';
import type { Team } from './gt3Livery';

const SPOKES = 10;

const lathe = (points: Array<[number, number]>, segments: number) =>
  new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments).rotateZ(-Math.PI / 2);

/** Raio forjado: larga no cubo, fina no meio e aberta em dois dedos no aro. */
function spoke(face: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.024, 0.045);
  shape.lineTo(-0.016, 0.13);
  shape.lineTo(-0.042, 0.232);
  shape.lineTo(-0.02, 0.232);
  shape.lineTo(0, 0.16);
  shape.lineTo(0.02, 0.232);
  shape.lineTo(0.042, 0.232);
  shape.lineTo(0.016, 0.13);
  shape.lineTo(0.024, 0.045);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 })
    .rotateY(Math.PI / 2);
  // O raio afunda em direção ao cubo.
  const { position } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    position.setX(i, position.getX(i) + face - 0.035 - 0.045 * Math.max(0, 1 - y / 0.232) ** 1.5);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Roda modelada para o lado direito do carro: a face externa olha para +x. */
export function wheelGeometries(team: Team) {
  const half = WHEEL_WIDTH / 2, r = WHEEL_RADIUS;
  // Pneu: flanco abaulado e banda lisa; as letras ficam no flanco (ver `createTyreTexture`).
  const tyre = lathe([
    [0.242, -half + 0.014], [0.27, -half + 0.002], [0.325, -half + 0.008], [0.343, -half + 0.026], [r, -half + 0.055],
    [r, half - 0.055], [0.343, half - 0.026], [0.325, half - 0.008], [0.27, half - 0.002], [0.242, half - 0.014],
  ], 40);
  const parts: THREE.BufferGeometry[] = [
    // Aro: barril escuro por dentro e borda usinada.
    tint(lathe([[0.226, -half + 0.02], [0.212, 0], [0.222, half - 0.045]], 36), 0x1c1e22),
    tint(lathe([[0.222, half - 0.045], [0.236, half - 0.03], [0.246, half - 0.01], [0.25, half - 0.008], [0.25, half - 0.016]], 36), 0xb4b9bf),
    tint(new THREE.CylinderGeometry(0.05, 0.062, 0.05, 20).rotateZ(-Math.PI / 2).translate(half - 0.085, 0, 0), 0x2c2f35),
    tint(new THREE.CylinderGeometry(0.024, 0.034, 0.045, 6).rotateZ(-Math.PI / 2).translate(half - 0.045, 0, 0), team.accent),
    // Disco ventilado e o miolo dele.
    tint(new THREE.CylinderGeometry(0.192, 0.192, 0.034, 36).rotateZ(Math.PI / 2).translate(0.0, 0, 0), 0x8f9499),
    tint(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 20).rotateZ(Math.PI / 2).translate(0.0, 0, 0), 0x24262a),
  ];
  const model = spoke(half);
  for (let i = 0; i < SPOKES; i++) parts.push(tint(model.clone().rotateX((i / SPOKES) * Math.PI * 2), 0x4a4f57));
  model.dispose();
  // Pinça de freio, na parte de trás do disco.
  const caliper = new THREE.Shape();
  caliper.absarc(0, 0, 0.202, -0.55, 0.55, false);
  caliper.absarc(0, 0, 0.125, 0.5, -0.5, true);
  return {
    tyre,
    metal: merge(parts),
    caliper: tint(new THREE.ExtrudeGeometry(caliper, { depth: 0.09, bevelEnabled: false, curveSegments: 6 })
      .translate(0, 0, -0.045).rotateY(-Math.PI / 2), team.accent),
  };
}
