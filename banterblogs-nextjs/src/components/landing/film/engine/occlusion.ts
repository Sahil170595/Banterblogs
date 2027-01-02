import * as THREE from 'three';
import { flagsOf, isInstanced, isMesh } from '../kit';

// Ambient occlusion for one machine, worked out without a GPU, so that it can
// be done in a worker and the machine arrives finished. Depth maps are drawn
// from evenly spread directions of the sky; each vertex then asks from how many
// of them it is seen, weighted by the cosine.

const { abs, ceil, cos, floor, max, sin, sqrt } = Math;

export interface OcclusionOptions {
  /** directions of the sky, and the side of a depth map in texels */
  directions: number;
  size: number;
  /** contrast of the result */
  power: number;
}

/** Slack when depths are compared, as a share of the machine's size. */
const BIAS = 0.0012;
const GOLDEN_ANGLE = 2.399963;
/** No corner is darker than this: light that bounces is not worked out. */
const DARKEST = 0.04;
/** The depth maps cover this much more than the machine. */
const MARGIN = 1.02;
/**
 * In the further copies of an instanced part, triangles smaller than this share of a depth texel cast nothing: bolts and
 * bevels, which are most of the triangles and none of the shade.
 */
const CRUMB = 0.5;

type Mesh = THREE.Mesh<THREE.BufferGeometry>;

function indexOf(geometry: THREE.BufferGeometry): ArrayLike<number> {
  if (!geometry.index) throw new Error('occlusion: a geometry without an index');
  return geometry.index.array;
}
const positionsOf = (geometry: THREE.BufferGeometry): ArrayLike<number> => geometry.attributes.position.array;
const copiesOf = (mesh: Mesh): number => (isInstanced(mesh) ? mesh.count : 1);
const isSeeThrough = ({ material }: Mesh) => [material].flat().some(({ transparent }) => transparent);

/** The meshes that shade and are shaded. */
function solidMeshes(root: THREE.Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  root.traverse((object) => {
    if (!isMesh(object) || !object.visible || !object.geometry.attributes.kit) return;
    if (!flagsOf(object).noOcclusion && !isSeeThrough(object)) meshes.push(object);
  });
  return meshes;
}

function boundsOf(mesh: Mesh): THREE.Sphere {
  const bounded = isInstanced(mesh) ? mesh : mesh.geometry;
  bounded.computeBoundingSphere();
  return bounded.boundingSphere ?? new THREE.Sphere();
}

/** How far from the machine's centre its furthest part reaches. */
function reachOf(meshes: readonly Mesh[]): number {
  const centre = new THREE.Vector3();
  let reach = 0;
  for (const mesh of meshes) {
    const bounds = boundsOf(mesh);
    centre.copy(bounds.center).applyMatrix4(mesh.matrixWorld);
    reach = max(reach, centre.length() + bounds.radius * mesh.matrixWorld.getMaxScaleOnAxis());
  }
  return reach;
}

/** The index of a geometry without its small triangles; `least` is an area. */
function withoutCrumbs(geometry: THREE.BufferGeometry, least: number): number[] {
  const p = positionsOf(geometry);
  const index = indexOf(geometry);
  const kept: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3;
    const b = index[i + 1] * 3;
    const c = index[i + 2] * 3;
    const x = p[b] - p[a];
    const y = p[b + 1] - p[a + 1];
    const z = p[b + 2] - p[a + 2];
    const X = p[c] - p[a];
    const Y = p[c + 1] - p[a + 1];
    const Z = p[c + 2] - p[a + 2];
    const twice = (y * Z - z * Y) ** 2 + (z * X - x * Z) ** 2 + (x * Y - y * X) ** 2;
    if (twice > 4 * least * least) kept.push(index[i], index[i + 1], index[i + 2]);
  }
  return kept;
}

/** A geometry that receives: its first copy stands for all of them. */
interface Receiver {
  geometry: THREE.BufferGeometry;
  /** where its vertices begin among all of them */
  first: number;
  count: number;
  /** turns its normals into the machine's space */
  normalMatrix: number[];
}

interface Solid {
  /** every vertex in the machine's own space, one run for each copy */
  positions: Float32Array;
  index: Uint32Array;
  receivers: Receiver[];
}

function gather(meshes: readonly Mesh[], least: number): Solid {
  const sieved = new Map<THREE.BufferGeometry, number[]>();
  const sieve = (geometry: THREE.BufferGeometry): number[] => {
    const known = sieved.get(geometry) ?? withoutCrumbs(geometry, least);
    sieved.set(geometry, known);
    return known;
  };
  let vertices = 0;
  let corners = 0;
  for (const mesh of meshes) {
    const copies = copiesOf(mesh);
    vertices += mesh.geometry.attributes.position.count * copies;
    corners += indexOf(mesh.geometry).length + (copies > 1 ? (copies - 1) * sieve(mesh.geometry).length : 0);
  }
  const positions = new Float32Array(vertices * 3);
  const index = new Uint32Array(corners);
  const receivers = new Map<THREE.BufferGeometry, Receiver>();
  const place = new THREE.Matrix4();
  let vertex = 0;
  let corner = 0;
  for (const mesh of meshes) {
    const { geometry } = mesh;
    const { count } = geometry.attributes.position;
    for (let copy = 0; copy < copiesOf(mesh); copy++) {
      if (isInstanced(mesh)) {
        mesh.getMatrixAt(copy, place);
        place.premultiply(mesh.matrixWorld);
      } else place.copy(mesh.matrixWorld);
      if (copy === 0 && !receivers.has(geometry)) {
        const normalMatrix = [...new THREE.Matrix3().setFromMatrix4(place).elements];
        receivers.set(geometry, { geometry, first: vertex, count, normalMatrix });
      }
      const triangles = copy ? sieve(geometry) : indexOf(geometry);
      for (let i = 0; i < triangles.length; i++) index[corner + i] = triangles[i] + vertex;
      corner += triangles.length;
      placeVertices(positions, vertex, positionsOf(geometry), count, place.elements);
      vertex += count;
    }
  }
  return { positions, index, receivers: [...receivers.values()] };
}

function placeVertices(
  out: Float32Array,
  first: number,
  p: ArrayLike<number>,
  count: number,
  m: readonly number[],
): void {
  for (let i = 0, k = first * 3; i < count * 3; i += 3, k += 3) {
    const x = p[i];
    const y = p[i + 1];
    const z = p[i + 2];
    out[k] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[k + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[k + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
}

function ballAround(positions: Float32Array): THREE.Sphere {
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  for (let i = 0; i < positions.length; i += 3) {
    box.expandByPoint(point.set(positions[i], positions[i + 1], positions[i + 2]));
  }
  return box.getBoundingSphere(new THREE.Sphere());
}

/** Six numbers to a vertex: its normal, and the point it asks from, lifted off its own surface. */
function askingPoints({ geometry, first, count, normalMatrix: m }: Receiver, positions: Float32Array, lift: number) {
  const { normal } = geometry.attributes;
  const stride = normal instanceof THREE.InterleavedBufferAttribute ? normal.data.stride : normal.itemSize;
  const n = normal.array;
  const points = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const x = n[i * stride];
    const y = n[i * stride + 1];
    const z = n[i * stride + 2];
    let X = m[0] * x + m[3] * y + m[6] * z;
    let Y = m[1] * x + m[4] * y + m[7] * z;
    let Z = m[2] * x + m[5] * y + m[8] * z;
    const scale = 1 / (sqrt(X * X + Y * Y + Z * Z) || 1);
    const o = i * 6;
    const w = (first + i) * 3;
    X *= scale;
    Y *= scale;
    Z *= scale;
    points[o] = X;
    points[o + 1] = Y;
    points[o + 2] = Z;
    points[o + 3] = positions[w] + X * lift;
    points[o + 4] = positions[w + 1] + Y * lift;
    points[o + 5] = positions[w + 2] + Z * lift;
  }
  return points;
}

/** One direction of the sky as a camera that looks along it, in texels across and up and a share of the size in depth. */
interface View {
  /** towards the sky */
  towards: Axis;
  across: Axis;
  up: Axis;
  scale: number;
  /** what is added after an axis is applied */
  acrossAt: number;
  upAt: number;
  depthAt: number;
  depthScale: number;
}
type Axis = readonly [x: number, y: number, z: number];

/** Above this height a direction counts as straight up, and the camera's own up is Z. */
const STEEP = 0.95;

function viewFrom(i: number, directions: number, ball: { centre: THREE.Vector3; radius: number }, half: number): View {
  const { centre, radius } = ball;
  const y = 1 - (2 * (i + 0.5)) / directions;
  const r = sqrt(1 - y * y);
  const angle = i * GOLDEN_ANGLE;
  const L: Axis = [r * cos(angle), y, r * sin(angle)];
  const [ux, uy, uz] = abs(y) > STEEP ? [0, 0, 1] : [0, 1, 0];
  const cross: Axis = [uy * L[2] - uz * L[1], uz * L[0] - ux * L[2], ux * L[1] - uy * L[0]];
  const unit = 1 / sqrt(cross[0] * cross[0] + cross[1] * cross[1] + cross[2] * cross[2]);
  const X: Axis = [cross[0] * unit, cross[1] * unit, cross[2] * unit];
  const Y: Axis = [L[1] * X[2] - L[2] * X[1], L[2] * X[0] - L[0] * X[2], L[0] * X[1] - L[1] * X[0]];
  const scale = half / radius;
  const depthScale = 1 / (2 * radius);
  return {
    towards: L,
    across: X,
    up: Y,
    scale,
    acrossAt: half - (centre.x * X[0] + centre.y * X[1] + centre.z * X[2]) * scale,
    upAt: half - (centre.x * Y[0] + centre.y * Y[1] + centre.z * Y[2]) * scale,
    depthAt: 0.5 + (centre.x * L[0] + centre.y * L[1] + centre.z * L[2]) * depthScale,
    depthScale,
  };
}

function project(out: Float32Array, positions: Float32Array, view: View): void {
  const { towards: L, across: X, up: Y, scale, acrossAt, upAt, depthAt, depthScale } = view;
  for (let i = 0; i < out.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    out[i] = (x * X[0] + y * X[1] + z * X[2]) * scale + acrossAt;
    out[i + 1] = (x * Y[0] + y * Y[1] + z * Y[2]) * scale + upAt;
    out[i + 2] = depthAt - (x * L[0] + y * L[1] + z * L[2]) * depthScale;
  }
}

/** Adds to each vertex, two numbers apiece, what it sees of this direction and what it could see at most. */
function ask(sums: Float32Array, points: Float32Array, depth: Float32Array, size: number, view: View): void {
  const { towards: L, across: X, up: Y, scale, acrossAt, upAt, depthAt, depthScale } = view;
  for (let o = 0, w = 0; o < points.length; o += 6, w += 2) {
    const cosine = points[o] * L[0] + points[o + 1] * L[1] + points[o + 2] * L[2];
    if (cosine <= 0) continue;
    sums[w + 1] += cosine;
    const x = points[o + 3];
    const y = points[o + 4];
    const z = points[o + 5];
    const column = ((x * X[0] + y * X[1] + z * X[2]) * scale + acrossAt) | 0;
    const row = ((x * Y[0] + y * Y[1] + z * Y[2]) * scale + upAt) | 0;
    const far = depthAt - (x * L[0] + y * L[1] + z * L[2]) * depthScale - BIAS;
    if (far <= depth[row * size + column]) sums[w] += cosine;
  }
}

/**
 * Writes how much of the sky each vertex sees into the first number of its `kit`. Meshes marked noOcclusion, and
 * see-through ones, neither shade nor are shaded. Instanced meshes shade with every copy and are shaded as their first.
 */
export function bakeOcclusion(root: THREE.Object3D, { directions, size, power }: OcclusionOptions): void {
  root.updateMatrixWorld(true);
  const meshes = solidMeshes(root);
  const texel = (2 * reachOf(meshes)) / size;
  const { positions, index, receivers } = gather(meshes, CRUMB * texel ** 2);
  const bounds = ballAround(positions);
  const ball = { centre: bounds.center, radius: bounds.radius * MARGIN };
  const asking = receivers.map((receiver) => ({
    ...receiver,
    points: askingPoints(receiver, positions, ball.radius * BIAS * 2),
    sums: new Float32Array(receiver.count * 2),
  }));
  const depth = new Float32Array(size * size);
  const projected = new Float32Array(positions.length);
  for (let i = 0; i < directions; i++) {
    const view = viewFrom(i, directions, ball, size / 2);
    project(projected, positions, view);
    depth.fill(1);
    drawDepth(depth, size, projected, index);
    for (const { points, sums } of asking) ask(sums, points, depth, size, view);
  }
  for (const { geometry, count, sums } of asking) {
    const { kit } = geometry.attributes;
    for (let i = 0; i < count; i++) {
      const most = sums[i * 2 + 1];
      kit.setX(i, most > 0 ? max(DARKEST, (sums[i * 2] / most) ** power) : 1);
    }
  }
}

/** Nearest depth of every triangle at the centres of the texels. Both sides count; most are smaller and leave early. */
function drawDepth(depth: Float32Array, size: number, points: Float32Array, index: Uint32Array): void {
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3;
    const b = index[t + 1] * 3;
    const c = index[t + 2] * 3;
    const ax = points[a];
    const bx = points[b];
    const cx = points[c];
    let left = ax < bx ? ax : bx;
    let right = ax > bx ? ax : bx;
    if (cx < left) left = cx;
    if (cx > right) right = cx;
    const column0 = ceil(left - 0.5);
    const column1 = ceil(right - 0.5);
    if (column0 >= column1) continue;
    const ay = points[a + 1];
    const by = points[b + 1];
    const cy = points[c + 1];
    let bottom = ay < by ? ay : by;
    let top = ay > by ? ay : by;
    if (cy < bottom) bottom = cy;
    if (cy > top) top = cy;
    const row0 = ceil(bottom - 0.5);
    const row1 = ceil(top - 0.5);
    if (row0 >= row1) continue;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area === 0) continue;

    // how the shares of b, c and a change from one texel to the next along a row (d), and from one row to the next (e)
    const k = 1 / area;
    const az = points[a + 2];
    const zb = points[b + 2] - az;
    const zc = points[c + 2] - az;
    const d1 = (cy - ay) * k;
    const e1 = -(cx - ax) * k;
    const d2 = -(by - ay) * k;
    const e2 = (bx - ax) * k;
    const d3 = -d1 - d2;
    const dz = d1 * zb + d2 * zc;
    const px = column0 + 0.5 - ax;
    for (let row = row0; row < row1; row++) {
      const py = row + 0.5 - ay;
      const r1 = px * d1 + py * e1;
      const r2 = px * d2 + py * e2;
      const r3 = 1 - r1 - r2;
      // each edge trims the run of texels, so the inner loop only compares depths
      let start = 0;
      let end = column1 - column0;
      if (d1 > 0) {
        const cut = -r1 / d1;
        if (cut > start) start = cut;
      } else if (d1 < 0) {
        const cut = -r1 / d1 + 1;
        if (cut < end) end = cut;
      } else if (r1 < 0) continue;
      if (d2 > 0) {
        const cut = -r2 / d2;
        if (cut > start) start = cut;
      } else if (d2 < 0) {
        const cut = -r2 / d2 + 1;
        if (cut < end) end = cut;
      } else if (r2 < 0) continue;
      if (d3 > 0) {
        const cut = -r3 / d3;
        if (cut > start) start = cut;
      } else if (d3 < 0) {
        const cut = -r3 / d3 + 1;
        if (cut < end) end = cut;
      } else if (r3 < 0) continue;
      start = ceil(start);
      end = floor(end);
      if (start >= end) continue;
      const first = row * size + column0;
      const last = first + end;
      let z = az + r1 * zb + r2 * zc + start * dz;
      for (let o = first + start; o < last; o++, z += dz) if (z < depth[o]) depth[o] = z;
    }
  }
}
