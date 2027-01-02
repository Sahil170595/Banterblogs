import * as THREE from 'three';
import { kitGeometry, markThin, type KitGeometry } from './geometry';
import { TAU, type Vec2, type Vec3 } from './maths';
import { merge } from './merge';
import { stand } from './placing';

// Round bars and what is built from them, and the plain mesh from rows of
// points that they are made with. Few triangles: a machine has hundreds.

const { abs, cos, hypot, max, round, sign, sin } = Math;

export interface GridPoint {
  p: Vec3;
  /** its normal */
  n: Vec3;
  uv?: Vec2;
  /** wear, -1 crevice to +1 bevel */
  edge?: number;
}

const DEGENERATE = 1e-16;

/** A surface through rows of points, wound to agree with their normals. closed joins the ends of each row; caps close the first and last. */
export function grid(rows: readonly (readonly GridPoint[])[], { closed = false, caps = false } = {}): KitGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const kit: number[] = [];
  const index: number[] = [];
  const width = rows[0].length;
  const add = (p: Vec3, n: Vec3, [u, v]: Vec2, edge: number) => {
    position.push(...p);
    normal.push(...n);
    uv.push(u, v);
    kit.push(1, edge, 0, 0);
  };
  const at = (values: readonly number[], i: number) =>
    new THREE.Vector3(values[i * 3], values[i * 3 + 1], values[i * 3 + 2]);
  const triangle = (a: number, b: number, c: number) => {
    const corner = at(position, a);
    const facing = at(position, b).sub(corner).cross(at(position, c).sub(corner));
    if (facing.lengthSq() < DEGENERATE) return;
    const outward = at(normal, a).add(at(normal, b)).add(at(normal, c));
    if (facing.dot(outward) >= 0) index.push(a, b, c);
    else index.push(a, c, b);
  };
  for (const row of rows) for (const point of row) add(point.p, point.n, point.uv ?? [0, 0], point.edge ?? 0);
  for (let j = 0; j + 1 < rows.length; j++) {
    for (let i = 0; i < (closed ? width : width - 1); i++) {
      const a = j * width + i;
      const b = j * width + ((i + 1) % width);
      triangle(a, b, a + width);
      triangle(b, b + width, a + width);
    }
  }
  if (caps) {
    const last = rows.length - 1;
    for (const [end, inner] of [
      [rows[0], rows[1]],
      [rows[last], rows[last - 1]],
    ]) {
      const outward = mainAxis(new THREE.Vector3(...end[0].p).sub(new THREE.Vector3(...inner[0].p)));
      const centre = new THREE.Vector3();
      for (const point of end) centre.add(new THREE.Vector3(...point.p));
      centre.divideScalar(width);
      const first = position.length / 3;
      add(centre.toArray(), outward, [0, 0], 0);
      for (const { p } of end) add(p, outward, [p[0], p[1]], 0);
      for (let i = 0; i < (closed ? width : width - 1); i++)
        triangle(first, first + 1 + i, first + 1 + ((i + 1) % width));
    }
  }
  return kitGeometry(position, normal, uv, kit, index);
}

/** The axis a direction mostly runs along, as a unit vector. */
function mainAxis({ x, y, z }: THREE.Vector3): Vec3 {
  const [ax, ay, az] = [abs(x), abs(y), abs(z)];
  return [
    sign(x) * Number(ax > az && ax > ay),
    sign(y) * Number(ay > az && ay >= ax),
    sign(z) * Number(az >= ax && az >= ay),
  ];
}

/** Wear of a round bar: a little shine all along it. */
const BAR_EDGE = 0.25;

/** A round bar from a to b with open ends. Five or six sides are enough for rails and antennas. */
export function rod(a: Vec3, b: Vec3, r = 0.01, sides = 6, endRadius = r): KitGeometry {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const axis = end.clone().sub(start);
  const length = axis.length();
  axis.divideScalar(length);
  const across = (abs(axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).cross(axis).normalize();
  const other = axis.clone().cross(across);
  const row = (centre: THREE.Vector3, radius: number, along: number): GridPoint[] =>
    Array.from({ length: sides + 1 }, (_, i) => {
      const angle = (i / sides) * TAU;
      const n = across.clone().multiplyScalar(cos(angle)).addScaledVector(other, sin(angle));
      const p = centre.clone().addScaledVector(n, radius).toArray();
      return { p, n: n.toArray(), uv: [along, angle * radius], edge: BAR_EDGE };
    });
  return markThin(grid([row(start, r, 0), row(end, endRadius, length)]), max(r, endRadius));
}

/** Rungs and diagonals of a truss are this much thinner than its four long bars. */
const TRUSS_WEB = 0.65;

export interface TrussOptions {
  /** width and height of its section */
  w?: number;
  h?: number;
  bays?: number;
  /** radius of the four long bars */
  r?: number;
}

/** A square truss of round bars from a to b. */
export function truss(a: Vec3, b: Vec3, { w = 0.2, bays = 6, r = 0.012, h = w }: TrussOptions = {}): KitGeometry {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const frame = stand(a, end.clone().sub(start));
  const length = start.distanceTo(end);
  const corners: Vec2[] = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ];
  const node = (corner: number, bay: number): Vec3 => {
    const [x, y] = corners[corner % 4];
    return new THREE.Vector3(x, y, (length * bay) / bays).applyMatrix4(frame).toArray();
  };
  const bars: KitGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    bars.push(rod(node(i, 0), node(i, bays), r, 6));
    for (let k = 0; k <= bays; k++) {
      bars.push(rod(node(i, k), node(i + 1, k), r * TRUSS_WEB, 4));
      if (k === bays) continue;
      const [from, to] = (k + i) % 2 ? [node(i, k), node(i + 1, k + 1)] : [node(i + 1, k), node(i, k + 1)];
      bars.push(rod(from, to, r * TRUSS_WEB, 4));
    }
  }
  return merge(bars);
}

export interface RailingOptions {
  /** height of the handrail */
  h?: number;
  r?: number;
  /** distance between posts */
  pitch?: number;
  closed?: boolean;
}
const MIDDLE_BAR = 0.52;

/** A handrail along a path: posts and two bars. It is what tells the eye how big a machine is. */
export function railing(
  path: readonly Vec3[],
  { h = 0.06, r = 0.0032, pitch = 0.09, closed = false }: RailingOptions = {},
): KitGeometry {
  const bars: KitGeometry[] = [];
  const points = closed ? [...path, path[0]] : path;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const posts = max(1, round(hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / pitch));
    for (const y of [h, h * MIDDLE_BAR]) bars.push(rod([a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], r, 4));
    for (let k = 0; k < posts; k++) {
      const along = (j: number) => a[j] + ((b[j] - a[j]) * k) / posts;
      const foot: Vec3 = [along(0), along(1), along(2)];
      bars.push(rod(foot, [foot[0], foot[1] + h, foot[2]], r, 4));
    }
  }
  return merge(bars);
}

/** Points on a circle about +Y, for railings and pipes that follow it. */
export const arcPoints = (r: number, a0: number, a1: number, count: number, y = 0): Vec3[] =>
  Array.from({ length: count + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / count;
    return [r * cos(a), y, r * sin(a)];
  });
