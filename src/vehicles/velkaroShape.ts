import * as THREE from 'three';
import modelUrl from './assets/velkaro.bin?url';
import { TEAM } from './gt3Livery';

// As formas do Velkaro. O arquivo sai de um script fora do jogo, que alisa a lataria
// e recorta vidros, luzes e entradas de ar (ver MAPA.md), já nas medidas do GT3.

export const VELKARO_PARTS = ['shell', 'windows', 'carbon', 'black', 'grilles', 'painted', 'pods', 'headlights', 'tailLights'] as const;
export type VelkaroShapes = Record<typeof VELKARO_PARTS[number], THREE.BufferGeometry>;

/** Quantos pontos (v) e índices (i) tem cada peça, e onde começa cada lista no arquivo. */
interface Part { v: number; i: number; p: number; n: number; u: number; f: number; c?: number }

/** Posições e UV vêm em frações desta medida. */
const REACH = 2.6;

function readShapes(buffer: ArrayBuffer): VelkaroShapes {
  const size = new Uint32Array(buffer, 0, 1)[0], start = 4 + size;
  const parts = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as Record<string, Part>;
  const base = new THREE.Color(TEAM.base);
  return Object.fromEntries(VELKARO_PARTS.map((name) => {
    const part = parts[name], geometry = new THREE.BufferGeometry();
    const metres = (at: number, count: number) => Float32Array.from(new Int16Array(buffer, start + at, count), (value) => (value / 32767) * REACH);
    geometry.setAttribute('position', new THREE.BufferAttribute(metres(part.p, part.v * 3), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buffer, start + part.n, part.v * 4), 4, true));
    geometry.setAttribute('uv', new THREE.BufferAttribute(metres(part.u, part.v * 2), 2));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, start + part.f, part.i), 1));
    if (part.c !== undefined || name === 'shell') {
      // O branco puro marca as peças pintadas na cor da equipe.
      const colours = new Float32Array(part.v * 3).fill(1);
      if (part.c !== undefined) {
        const own = new Uint8Array(buffer, start + part.c, part.v * 4);
        for (let i = 0; i < part.v; i++) {
          if (own[i * 4] === 255) base.toArray(colours, i * 3);
          else for (let k = 0; k < 3; k++) colours[i * 3 + k] = own[i * 4 + k] / 255;
        }
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    }
    return [name, geometry];
  })) as VelkaroShapes;
}

let shapes: VelkaroShapes | null = null;
/** Baixa o modelo uma vez; precisa terminar antes de o primeiro Velkaro ser montado. */
export async function loadVelkaro() {
  if (shapes) return;
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`Modelo do Velkaro: ${response.status}`);
  shapes = readShapes(await response.arrayBuffer());
}

/** `null` enquanto o modelo não chegou. */
export const velkaroShapes = () => shapes;
