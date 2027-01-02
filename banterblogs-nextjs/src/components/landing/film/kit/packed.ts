import * as THREE from 'three';
import type { MaterialKey } from '../materials/keys';
import type { Assemblies } from './assembly';
import { geometryFlagsOf } from './flags';
import { THIN, indexOf, type KitGeometry } from './geometry';

// A machine on its way from the worker to the page: plain arrays that can be
// handed over without copying, and small enough to keep on the GPU.

const { max, min, round } = Math;

/** The most a 16 and an 8 bit signed number can hold, for values from -1 to 1. */
const SHORT = 32767;
const BYTE = 127;
/** Up to here vertex numbers fit in 16 bits. */
const SHORT_INDEX = 65536;

export interface PackedPart {
  group: string;
  material: MaterialKey;
  /** the fourth number of each normal is the radius of a thin bar, as a share of THIN */
  thin: boolean;
  position: Float32Array<ArrayBuffer>;
  /** four to a vertex */
  normal: Int16Array<ArrayBuffer>;
  uv: Float32Array<ArrayBuffer>;
  kit: Int8Array<ArrayBuffer>;
  index: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
  /** length of the full index, when a far one follows it */
  full?: number;
}

/** Float attribute to whole numbers, `size` to a vertex: a third of the memory, and no loss anyone can see. */
function quantise<T extends Int16Array | Int8Array>(
  source: THREE.BufferAttribute,
  size: number,
  scale: number,
  out: T,
): T {
  const { array, count, itemSize } = source;
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < itemSize; k++) out[i * size + k] = round(max(-1, min(1, array[i * itemSize + k])) * scale);
  }
  return out;
}

const floats = (attribute: THREE.BufferAttribute): Float32Array<ArrayBuffer> => new Float32Array(attribute.array);

function packPart(group: string, material: MaterialKey, geometry: KitGeometry): PackedPart {
  const { position, normal, uv, kit, thin } = geometry.attributes;
  const { count } = position;
  const normals = quantise(normal, 4, SHORT, new Int16Array(count * 4));
  if (thin) for (let i = 0; i < count; i++) normals[i * 4 + 3] = round(min(1, thin.getX(i) / THIN) * SHORT);
  const index = indexOf(geometry).array;
  return {
    group,
    material,
    thin: Boolean(thin),
    position: floats(position),
    normal: normals,
    uv: floats(uv),
    kit: quantise(kit, 4, BYTE, new Int8Array(count * 4)),
    index: count < SHORT_INDEX ? new Uint16Array(index) : new Uint32Array(index),
  };
}

export const packAssemblies = (assemblies: Assemblies): PackedPart[] =>
  Object.entries(assemblies).flatMap(([group, assembly]) =>
    assembly.geometries().map(([material, geometry]) => packPart(group, material, geometry)),
  );

/** A machine's geometry by group: what rig() is given. */
export type Parts = Readonly<Record<string, readonly PartGeometry[]>>;
export type PartGeometry = readonly [material: MaterialKey, geometry: THREE.BufferGeometry];

/** Packed parts as geometry. The arrays are shared, not copied. */
export function unpackParts(packed: readonly PackedPart[]): Parts {
  const parts: Record<string, PartGeometry[]> = {};
  for (const part of packed) (parts[part.group] ??= []).push([part.material, unpackPart(part)]);
  return parts;
}

function unpackPart(part: PackedPart): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(part.position, 3));
  if (part.thin) {
    const shared = new THREE.InterleavedBuffer(part.normal, 4);
    geometry.setAttribute('normal', new THREE.InterleavedBufferAttribute(shared, 3, 0, true));
    geometry.setAttribute('thin', new THREE.InterleavedBufferAttribute(shared, 1, 3, true));
  } else {
    geometry.setAttribute('normal', new THREE.BufferAttribute(part.normal, 4, true));
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(part.uv, 2));
  geometry.setAttribute('kit', new THREE.BufferAttribute(part.kit, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(part.index, 1));
  if (part.full) {
    geometryFlagsOf(geometry).full = part.full;
    geometry.setDrawRange(0, part.full);
  }
  return geometry;
}
