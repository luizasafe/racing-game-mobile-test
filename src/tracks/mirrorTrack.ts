import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOT_IN_MIRRORS, ONLY_IN_MIRRORS } from '../graphics/layers';

/** Lado de cada região, em metros. */
const REGION = 320;
/** Malhas menores do que isto não compensam a chamada de desenho a mais. */
const MIN_TRIANGLES = 3000;

/** Malhas com a mesma chave podem virar uma só. */
function kinship({ geometry, material, receiveShadow, renderOrder }: THREE.Mesh) {
  const attributes = Object.entries(geometry.attributes).map(([name, { itemSize }]) => `${name}${itemSize}`).sort();
  return [(material as THREE.Material).uuid, receiveShadow, renderOrder, ...attributes].join('|');
}

/**
 * O chão, a pista e as faixas são malhas do circuito inteiro: poucas chamadas de
 * desenho, mas todos os triângulos. Para a câmera principal vale a pena; nos
 * retrovisores, que veem uma fatia estreita, não. Eles usam estas cópias, juntas por
 * material e divididas por região, que só vão para a placa de vídeo se estão à vista.
 */
export function addMirrorTrack(scene: THREE.Scene) {
  const families = new Map<string, THREE.Mesh[]>();
  for (const object of scene.children) {
    const mesh = object as THREE.Mesh & { isInstancedMesh?: boolean };
    if (!mesh.isMesh || mesh.isInstancedMesh || Array.isArray(mesh.material) || !mesh.geometry.index || !mesh.frustumCulled) continue;
    // Só as malhas do circuito, que já estão em coordenadas do mundo.
    if (mesh.geometry.index.count / 3 < MIN_TRIANGLES || mesh.position.lengthSq() > 0) continue;
    const key = kinship(mesh);
    families.set(key, [...(families.get(key) ?? []), mesh]);
  }
  const corner = new THREE.Vector3();
  for (const family of families.values()) {
    const [first] = family, whole = family.length > 1 ? mergeGeometries(family.map(({ geometry }) => geometry)) : first.geometry;
    const { position } = whole.attributes, source = whole.index!;
    const regions = new Map<string, number[]>();
    for (let i = 0; i < source.count; i += 3) {
      corner.fromBufferAttribute(position, source.getX(i));
      const key = `${Math.floor(corner.x / REGION)}:${Math.floor(corner.z / REGION)}`;
      const list = regions.get(key) ?? [];
      regions.set(key, list);
      list.push(source.getX(i), source.getX(i + 1), source.getX(i + 2));
    }
    for (const list of regions.values()) {
      const part = new THREE.BufferGeometry(), bounds = new THREE.Box3();
      for (const [name, attribute] of Object.entries(whole.attributes)) part.setAttribute(name, attribute);
      part.setIndex(list);
      for (const vertex of list) bounds.expandByPoint(corner.fromBufferAttribute(position, vertex));
      part.boundingBox = bounds;
      part.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
      const piece = new THREE.Mesh(part, first.material);
      piece.receiveShadow = first.receiveShadow;
      piece.renderOrder = first.renderOrder;
      piece.layers.set(ONLY_IN_MIRRORS);
      scene.add(piece);
    }
    for (const mesh of family) mesh.layers.set(NOT_IN_MIRRORS);
  }
}
