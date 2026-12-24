import * as THREE from 'three';
import { asphaltTextures, grassTexture, gravelTexture, patchTexture } from './groundTextures';

// Materiais do chão. As coordenadas de textura são sempre em metros (x e z do
// mundo), para grama e brita continuarem de uma malha para a outra sem emenda.

export interface GroundMaterials {
  asphalt: THREE.Material;
  /** Asfalto sem traçado de corrida, para os boxes. */
  apron: THREE.Material;
  grass: THREE.Material;
  terrain: THREE.Material;
  gravel: THREE.Material;
  /** Chão molhado: escuro, com brilho e poças no asfalto. */
  setWet(wet: boolean): void;
}

/** Tamanho de uma repetição, em metros. */
const ASPHALT_TILE = 2.6, GRASS_TILE = 4.2, GRAVEL_TILE = 2.4;
/** Quanto o asfalto seco reflete o céu. */
const ROAD_REFLECTION = 0.5;

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

const PATCHES = /* glsl */`
uniform sampler2D patches;
varying vec2 vGround;`;

function withPatches(shader: Shader, patches: THREE.Texture) {
  shader.uniforms.patches = { value: patches };
  shader.vertexShader = `varying vec2 vGround;\n${shader.vertexShader}`
    .replace('#include <uv_vertex>', '#include <uv_vertex>\n vGround = uv;');
  shader.fragmentShader = `${PATCHES}\n${shader.fragmentShader}`;
}

export function createGroundMaterials(reflections: THREE.Texture): GroundMaterials {
  const patches = patchTexture();
  const side = THREE.DoubleSide;

  const asphaltMaterial = (racing: boolean) => {
    const { map, normalMap } = shared;
    const material = new THREE.MeshStandardMaterial({
      map, normalMap, normalScale: new THREE.Vector2(0.55, 0.55), envMap: reflections,
      envMapIntensity: ROAD_REFLECTION, roughness: 0.86, side,
    });
    material.onBeforeCompile = (shader) => {
      withPatches(shader, patches);
      if (racing) {
        // road: afastamento do centro, afastamento do traçado, freada (0 a 1), distância na volta.
        shader.vertexShader = `attribute vec4 road;\nattribute float edge;\nvarying vec4 vRoad;\nvarying float vEdge;\n${shader.vertexShader}`
          .replace('#include <uv_vertex>', '#include <uv_vertex>\n vRoad = road; vEdge = edge; vGround = uv;');
        shader.fragmentShader = `varying vec4 vRoad;\nvarying float vEdge;\n${shader.fragmentShader}`;
      }
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', /* glsl */`
          vec3 wide = texture2D(patches, vGround / 61.0).rgb;
          vec3 middle = texture2D(patches, vGround / 9.7).rgb;
          float rubber = 0.0;
          ${racing ? /* glsl */`
          float off = vRoad.x - vRoad.y;
          vec2 along = vec2(off * 0.42, vRoad.w / 46.0);
          float streak = texture2D(patches, along).g;
          rubber = exp(-off * off / 5.5) * (0.42 + 0.3 * streak);
          float wheel = (abs(off) - 0.78) / 0.24, wheels = exp(-wheel * wheel);
          rubber += wheels * (0.1 + vRoad.z * 0.62 * smoothstep(0.32, 0.6, texture2D(patches, vec2(off * 0.13, vRoad.w / 118.0)).b));
          // Emendas entre as faixas de asfalto.
          float seam = abs(abs(vRoad.x + 0.4) - 3.1);
          rubber += 0.32 * (1.0 - smoothstep(0.02, 0.05 + fwidth(vRoad.x), seam)) * min(1.0, 0.05 / fwidth(vRoad.x)) ;
          // Poeira clara acumulada fora do traçado, perto das bordas.
          float dust = (1.0 - smoothstep(0.0, 2.6, vEdge)) * (0.35 + middle.b * 0.6);
          rubber = clamp(rubber, 0.0, 0.85);` : 'float dust = 0.0;'}
          diffuseColor.rgb *= texture2D(map, vMapUv).rgb * (0.78 + 0.3 * wide.r + 0.22 * middle.g);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.135, 0.105), dust * 0.4);
          diffuseColor.rgb *= 1.0 - 0.74 * rubber;
          #ifdef WET
          // A água junta nas manchas largas; por onde os carros passam ela é jogada para fora.
          float puddle = smoothstep(0.46, 0.58, wide.g * 0.55 + middle.b * 0.45 - rubber * 0.16);
          diffuseColor.rgb *= mix(0.5, 0.34, puddle);
          #endif`)
        .replace('#include <roughnessmap_fragment>', /* glsl */`
          float roughnessFactor = roughness - rubber * 0.24 + (middle.r - 0.5) * 0.12;
          #ifdef WET
          roughnessFactor = mix(0.3 + (middle.r - 0.5) * 0.14, 0.04, puddle);
          #endif`)
        .replace('#include <normal_fragment_maps>', /* glsl */`
          #include <normal_fragment_maps>
          #ifdef WET
          // A lâmina de água cobre os grãos.
          normal = normalize(mix(normal, nonPerturbedNormal, 0.45 + 0.52 * puddle));
          #endif`);
    };
    material.customProgramCacheKey = () => (racing ? 'asphalt-racing' : 'asphalt');
    return material;
  };
  const shared = asphaltTextures();
  for (const texture of [shared.map, shared.normalMap]) texture.repeat.setScalar(1 / ASPHALT_TILE);

  const grassMap = grassTexture();
  grassMap.repeat.setScalar(1 / GRASS_TILE);
  const grassMaterial = (vertexColors: boolean) => {
    const material = new THREE.MeshLambertMaterial({ map: grassMap, vertexColors, side });
    material.onBeforeCompile = (shader) => {
      withPatches(shader, patches);
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
        vec3 wide = texture2D(patches, vGround / 143.0).rgb;
        vec3 middle = texture2D(patches, vGround / 23.0).rgb;
        // Uma segunda leitura, girada e maior, esconde a repetição da textura.
        vec3 blades = texture2D(map, vMapUv).rgb * 0.62
          + texture2D(map, mat2(0.8, 0.6, -0.6, 0.8) * vMapUv * 0.23).rgb * 0.38;
        float dry = smoothstep(0.42, 0.85, wide.r * 0.6 + middle.b * 0.4);
        blades *= 0.72 + 0.34 * middle.g + 0.3 * wide.g;
        blades = mix(blades, blades * vec3(1.75, 1.22, 0.9) + vec3(0.016, 0.01, 0.0), dry * 0.9);
        diffuseColor.rgb *= blades * 1.5;
        #ifdef WET
        diffuseColor.rgb *= 0.78;
        #endif`);
    };
    material.customProgramCacheKey = () => 'grass';
    return material;
  };

  const gravelMap = gravelTexture();
  gravelMap.repeat.setScalar(1 / GRAVEL_TILE);
  const gravel = new THREE.MeshLambertMaterial({ map: gravelMap, side });
  gravel.onBeforeCompile = (shader) => {
    withPatches(shader, patches);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      #include <map_fragment>
      vec3 middle = texture2D(patches, vGround / 17.0).rgb;
      diffuseColor.rgb *= 0.72 + 0.5 * middle.r;
      #ifdef WET
      diffuseColor.rgb *= 0.62;
      #endif`);
  };
  gravel.customProgramCacheKey = () => 'gravel';

  const asphalt = asphaltMaterial(true), apron = asphaltMaterial(false);
  const grass = grassMaterial(false), terrain = grassMaterial(true);
  return {
    asphalt, apron, grass, terrain, gravel,
    setWet(wet) {
      for (const road of [asphalt, apron]) road.envMapIntensity = wet ? 1.3 : ROAD_REFLECTION;
      for (const material of [asphalt, apron, grass, terrain, gravel] as (THREE.Material & { defines?: Record<string, unknown> })[]) {
        const { WET: _, ...others } = material.defines ?? {};
        material.defines = wet ? { ...others, WET: '' } : others;
        material.needsUpdate = true;
      }
    },
  };
}
