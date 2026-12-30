import * as THREE from 'three';
import carmimUrl from './assets/carmim.bin?url';
import lacertaUrl from './assets/lacerta.bin?url';
import velkaroUrl from './assets/velkaro.bin?url';
import vesperaUrl from './assets/vespera.bin?url';
import type { Gt3Id } from '../physics/carSpecs';
import { TEAM } from './gt3Livery';

// Carrocerias feitas fora do jogo, por um script para cada carro (ver MAPA.md), já nas medidas do GT3.

/** GT3 com carroceria em arquivo; a do primeiro é montada em código. */
export type FileBodyId = Exclude<Gt3Id, 'gt3'>;
const FILES: Record<FileBodyId, string> = { velkaro: velkaroUrl, lacerta: lacertaUrl, carmim: carmimUrl, vespera: vesperaUrl };

const BODY_PARTS = ['shell', 'windows', 'carbon', 'black', 'grilles', 'painted', 'pods', 'headlights', 'tailLights'] as const;
/** `rim` só vem no arquivo de quem tem roda própria. */
export type BodyShapes = Record<typeof BODY_PARTS[number], THREE.BufferGeometry> & { rim?: THREE.BufferGeometry };

/**
 * Quantos pontos (v) e índices (i) tem cada peça, e onde começa cada lista no arquivo:
 * posições, normais, UV, faces, cores (c) ou só a sombra dos cantos (s).
 */
interface Part { v: number; i: number; p: number; n: number; u: number; f: number; c?: number; s?: number }

/** Posições e UV vêm em frações desta medida. */
const REACH = 2.6;

function readShapes(buffer: ArrayBuffer): BodyShapes {
  const size = new Uint32Array(buffer, 0, 1)[0], start = 4 + size;
  const parts = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as Record<string, Part>;
  const base = new THREE.Color(TEAM.base);
  return Object.fromEntries(Object.entries(parts).map(([name, part]) => {
    const geometry = new THREE.BufferGeometry();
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
      } else if (part.s !== undefined) {
        new Uint8Array(buffer, start + part.s, part.v).forEach((shade, i) => colours.fill(shade / 255, i * 3, i * 3 + 3));
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    }
    return [name, geometry];
  })) as BodyShapes;
}

const shapes: Partial<Record<FileBodyId, BodyShapes>> = {};
/** Baixa as carrocerias uma vez; precisa terminar antes de o primeiro carro delas ser montado. */
export async function loadBodies() {
  await Promise.all((Object.keys(FILES) as FileBodyId[]).filter((id) => !shapes[id]).map(async (id) => {
    try {
      const response = await fetch(FILES[id]);
      if (!response.ok) throw new Error(`Modelo ${id}: ${response.status}`);
      shapes[id] = readShapes(await response.arrayBuffer());
    } catch (error) {
      // Sem o arquivo, este carro aparece com a carroceria do primeiro GT3.
      console.warn(error);
    }
  }));
}

/** `null` enquanto o modelo não chegou. */
export const bodyShapes = (id: FileBodyId) => shapes[id] ?? null;
