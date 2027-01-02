import * as THREE from 'three';
import { adoptGeometry, indexOf, kitGeometry, type KitGeometry } from './geometry';

const { abs, hypot, max } = Math;

export interface MergeOptions {
  seed?: number;
  /** moves the part to its own place on the shared surface maps; null leaves it where it was made */
  uv?: readonly [number, number] | null;
  heat?: number;
}
export type MergePart = readonly [geometry: THREE.BufferGeometry, matrix?: THREE.Matrix4, options?: MergeOptions];

const asKit = (geometry: THREE.BufferGeometry): KitGeometry =>
  geometry.attributes.kit ? (geometry as KitGeometry) : adoptGeometry(geometry);

/** One geometry out of many, each placed by its matrix. Mirrored parts keep their outside outside. */
export function merge(list: readonly (THREE.BufferGeometry | MergePart)[]): KitGeometry {
  const parts = list.map((item) => {
    const [geometry, matrix, options = {}] = item instanceof THREE.BufferGeometry ? ([item] as const) : item;
    return { geometry: asKit(geometry), matrix, options };
  });
  const vertices = parts.reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0);
  const corners = parts.reduce((sum, { geometry }) => sum + indexOf(geometry).count, 0);
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const uv = new Float32Array(vertices * 2);
  const kit = new Float32Array(vertices * 4);
  const thin = parts.some(({ geometry }) => geometry.attributes.thin) ? new Float32Array(vertices) : null;
  const index = new Uint32Array(corners);
  let first = 0;
  let corner = 0;
  for (const { geometry, matrix, options } of parts) {
    const { attributes } = geometry;
    const count = attributes.position.count;
    placeVertices(attributes.position, attributes.normal, matrix, position, normal, first);
    uv.set(attributes.uv.array, first * 2);
    kit.set(attributes.kit.array, first * 4);
    if (thin && attributes.thin) {
      const grown = matrix ? Math.cbrt(abs(matrix.determinant())) : 1;
      for (let i = 0; i < count; i++) thin[first + i] = attributes.thin.getX(i) * grown;
    }
    for (let i = first; i < first + count; i++) {
      if (options.seed !== undefined) kit[i * 4 + 3] = options.seed;
      if (options.heat !== undefined) kit[i * 4 + 2] = options.heat;
      if (options.uv) {
        uv[i * 2] += options.uv[0];
        uv[i * 2 + 1] += options.uv[1];
      }
    }
    const source = indexOf(geometry).array;
    const mirrored = matrix !== undefined && matrix.determinant() < 0;
    for (let i = 0; i < source.length; i += 3) {
      index[corner++] = source[i] + first;
      index[corner++] = source[i + (mirrored ? 2 : 1)] + first;
      index[corner++] = source[i + (mirrored ? 1 : 2)] + first;
    }
    first += count;
  }
  const merged = kitGeometry(position, normal, uv, kit, index);
  if (thin) merged.setAttribute('thin', new THREE.BufferAttribute(thin, 1));
  return merged;
}

function placeVertices(
  fromPosition: THREE.BufferAttribute,
  fromNormal: THREE.BufferAttribute,
  matrix: THREE.Matrix4 | undefined,
  position: Float32Array,
  normal: Float32Array,
  first: number,
): void {
  if (!matrix) {
    position.set(fromPosition.array, first * 3);
    normal.set(fromNormal.array, first * 3);
    return;
  }
  const v = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
  for (let i = 0; i < fromPosition.count; i++) {
    v.fromBufferAttribute(fromPosition, i)
      .applyMatrix4(matrix)
      .toArray(position, (first + i) * 3);
    v.fromBufferAttribute(fromNormal, i)
      .applyMatrix3(normalMatrix)
      .normalize()
      .toArray(normal, (first + i) * 3);
  }
}

/** The geometry moved by a matrix, as a copy. */
export const transformed = (geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): KitGeometry =>
  merge([[geometry, matrix]]);

/** Vertex numbers of an edge as one key: a geometry here never has as many vertices as this. */
const EDGE_KEY = 4194304;

/** Splits long triangles until no edge is longer than `longest`. Wide flat faces need it, because occlusion is kept per vertex. */
export function tessellate(geometry: KitGeometry, longest = 0.15): KitGeometry {
  const p = [...geometry.attributes.position.array];
  const n = [...geometry.attributes.normal.array];
  const u = [...geometry.attributes.uv.array];
  const k = [...geometry.attributes.kit.array];
  const halves = new Map<number, number>();
  const out: number[] = [];
  const limit = longest * longest;
  const squaredLength = (i: number, j: number) =>
    (p[i * 3] - p[j * 3]) ** 2 + (p[i * 3 + 1] - p[j * 3 + 1]) ** 2 + (p[i * 3 + 2] - p[j * 3 + 2]) ** 2;
  // two triangles that share an edge share the vertex that halves it
  const half = (i: number, j: number): number => {
    const key = i < j ? i * EDGE_KEY + j : j * EDGE_KEY + i;
    const known = halves.get(key);
    if (known !== undefined) return known;
    const made = p.length / 3;
    for (let c = 0; c < 3; c++) p.push((p[i * 3 + c] + p[j * 3 + c]) / 2);
    const x = n[i * 3] + n[j * 3];
    const y = n[i * 3 + 1] + n[j * 3 + 1];
    const z = n[i * 3 + 2] + n[j * 3 + 2];
    const length = hypot(x, y, z) || 1;
    n.push(x / length, y / length, z / length);
    for (let c = 0; c < 2; c++) u.push((u[i * 2 + c] + u[j * 2 + c]) / 2);
    for (let c = 0; c < 4; c++) k.push((k[i * 4 + c] + k[j * 4 + c]) / 2);
    halves.set(key, made);
    return made;
  };
  const source = indexOf(geometry).array;
  const pending: [number, number, number][] = [];
  for (let i = 0; i < source.length; i += 3) pending.push([source[i], source[i + 1], source[i + 2]]);
  for (let next = pending.pop(); next; next = pending.pop()) {
    const [a, b, c] = next;
    const ab = squaredLength(a, b);
    const bc = squaredLength(b, c);
    const ca = squaredLength(c, a);
    const most = max(ab, bc, ca);
    if (most <= limit) {
      out.push(a, b, c);
    } else if (most === ab) {
      const m = half(a, b);
      pending.push([a, m, c], [m, b, c]);
    } else if (most === bc) {
      const m = half(b, c);
      pending.push([a, b, m], [a, m, c]);
    } else {
      const m = half(c, a);
      pending.push([a, b, m], [m, b, c]);
    }
  }
  return kitGeometry(p, n, u, k, out);
}
