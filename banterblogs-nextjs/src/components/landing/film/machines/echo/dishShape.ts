import * as THREE from 'three';
import { MeshBuilder, TAU, grid, markThin, type GridPoint, type KitGeometry, type Vec2, type Vec3 } from '../../kit';

// The shape of a dish of radius 1 whose axis is +Y, places on the back of it,
// and the small parts that are there by the hundred: a few triangles each, and
// every end of them closed.

const { cos, hypot, sign, sin } = Math;

/** Radius of the circle on the hub that the petals are hinged to. */
export const HINGE = 0.17;
export const FOCAL_LENGTH = 0.44;

/** Height of the paraboloid over its hinge circle. */
export const rise = (r: number) => (r * r - HINGE * HINGE) / (4 * FOCAL_LENGTH);

/** The way the face looks at radius r: away from the axis, and along it. */
function facing(r: number): Vec2 {
  const slope = r / (2 * FOCAL_LENGTH);
  const length = hypot(slope, 1);
  return [-slope / length, 1 / length];
}

export function normalOn(r: number, angle: number): Vec3 {
  const [out, up] = facing(r);
  return [out * cos(angle), up, out * sin(angle)];
}

/** A point `deep` behind the face, in a petal's own frame: the origin is the hinge. */
export function behind(r: number, angle: number, deep = 0): Vec3 {
  const [out, up] = facing(r);
  const radius = r - out * deep;
  return [radius * cos(angle) - HINGE, rise(r) - up * deep, radius * sin(angle)];
}

/** Lays a part that stands on z = 0 on the back of the dish: +Z looks away from it, +Y runs out to the rim. */
export function onBack(r: number, angle: number, deep = 0): THREE.Matrix4 {
  const z = new THREE.Vector3(...normalOn(r, angle)).negate();
  const x = new THREE.Vector3(sin(angle), 0, -cos(angle));
  return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(...behind(r, angle, deep));
}

/** The points round a bar at p, whose section lies in the plane of `across` and `other`. */
function round(p: Vec3, across: Vec3, other: Vec3, r: number, sides: number, along: number): GridPoint[] {
  return Array.from({ length: sides + 1 }, (_, i) => {
    const angle = (i / sides) * TAU;
    const n = across.map((a, k) => a * cos(angle) + other[k] * sin(angle)) as [number, number, number];
    return { p: [p[0] + r * n[0], p[1] + r * n[1], p[2] + r * n[2]], n, uv: [along, angle * r] };
  });
}

/** A bar bent round the dish's axis, `radius` from it, from -half to half (radians). Something must cover its ends. */
export function hoop(radius: number, y: number, r: number, half: number, steps: number, sides: number): KitGeometry {
  const rows = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = half * ((2 * i) / steps - 1);
    const out: Vec3 = [cos(angle), 0, sin(angle)];
    return round([radius * out[0] - HINGE, y, radius * out[2]], out, [0, 1, 0], r, sides, angle * radius);
  });
  return markThin(grid(rows), r);
}

/** A bar through points of the plane z = 0, shaded as one smooth bend and closed at both ends. */
export function bentBar(points: readonly Vec3[], r: number, sides: number): KitGeometry {
  const last = points.length - 1;
  let along = 0;
  const rows = points.map((p, i) => {
    const [a, b] = [points[Math.max(i - 1, 0)], points[Math.min(i + 1, last)]];
    const length = hypot(b[0] - a[0], b[1] - a[1]);
    if (i) along += hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]);
    return round(p, [(a[1] - b[1]) / length, (b[0] - a[0]) / length, 0], [0, 0, 1], r, sides, along);
  });
  const end = (i: number, next: number): GridPoint[][] => {
    const [p, q] = [points[i], points[next]];
    const length = hypot(p[0] - q[0], p[1] - q[1]);
    const n: Vec3 = [(p[0] - q[0]) / length, (p[1] - q[1]) / length, 0];
    return [rows[i].map((): GridPoint => ({ p, n })), rows[i].map((on): GridPoint => ({ p: on.p, n }))];
  };
  return markThin(grid([...end(0, 1), ...rows, ...end(last, last - 1).reverse()]), r);
}

/** A turned part about +Z with flat faces, through [z, radius]; it is closed if that begins and ends at radius 0. */
export function spun(profile: readonly Vec2[], sides: number): KitGeometry {
  const rows = profile.slice(1).flatMap(([z1, r1], i) => {
    const [z0, r0] = profile[i];
    const length = hypot(z1 - z0, r1 - r0);
    const [out, along] = [(z1 - z0) / length, (r0 - r1) / length];
    const row = (z: number, r: number) =>
      Array.from({ length: sides + 1 }, (_, j): GridPoint => {
        const angle = (j / sides) * TAU;
        const [c, s] = [cos(angle), sin(angle)];
        return { p: [r * c, r * s, z], n: [out * c, out * s, along], uv: [z, angle * r] };
      });
    return [row(z0, r0), row(z1, r1)];
  });
  return grid(rows);
}

/** A bar along +Z about the origin with closed ends. */
export const pin = (length: number, r: number, sides: number): KitGeometry =>
  spun(
    [
      [-length / 2, 0],
      [-length / 2, r],
      [length / 2, r],
      [length / 2, 0],
    ],
    sides,
  );

/** A rivet on z = 0: a cone that is shaded as a dome. */
export function rivet(r: number, sides: number): KitGeometry {
  const HEIGHT = 0.6;
  const LEAN = 0.85;
  const WORN = 0.5;
  const builder = new MeshBuilder();
  const top = builder.vertex(0, 0, r * HEIGHT, 0, 0, 1, 0, 0, WORN);
  const foot = Array.from({ length: sides }, (_, i) => {
    const angle = (i / sides) * TAU;
    const [x, y] = [cos(angle), sin(angle)];
    return builder.vertex(r * x, r * y, 0, LEAN * x, LEAN * y, hypot(1, LEAN) - LEAN, r * x, r * y);
  });
  foot.forEach((corner, i) => builder.triangle(top, corner, foot[(i + 1) % sides]));
  return builder.build();
}

/** A convex piece of plate on z = 0, drawn in by `slope` at its top. It has an underside only if it stands free. */
export function cutPlate(shape: readonly Vec2[], thick: number, slope = 0, free = false): KitGeometry {
  const builder = new MeshBuilder();
  const top = shape.map(([x, y]): Vec2 => [x - sign(x) * slope, y - sign(y) * slope]);
  const cap = (outline: readonly Vec2[], z: number, facing: 1 | -1) => {
    const corners = outline.map(([x, y]) => builder.vertex(x, y, z, 0, 0, facing, x, y));
    for (let i = 2; i < corners.length; i++) builder.triangle(corners[0], corners[i - 1], corners[i]);
  };
  cap(top, thick, 1);
  if (free) cap(shape, 0, -1);
  shape.forEach(([x0, y0], i) => {
    const next = (i + 1) % shape.length;
    const [x1, y1] = shape[next];
    const length = hypot(x1 - x0, y1 - y0);
    const lean = slope / hypot(slope, thick);
    const upright = Math.sqrt(1 - lean * lean);
    const n: Vec3 = [((y1 - y0) / length) * upright, ((x0 - x1) / length) * upright, lean];
    const wall = [
      [x0, y0, 0],
      [x1, y1, 0],
      [...top[next], thick],
      [...top[i], thick],
    ].map(([x, y, z], corner) => builder.vertex(x, y, z, ...n, corner % 3 ? length : 0, z));
    builder.triangle(wall[0], wall[1], wall[2]);
    builder.triangle(wall[0], wall[2], wall[3]);
  });
  return builder.build();
}

/** A small block on z = 0 with sloping sides; nothing is under it. */
export function pad(width: number, height: number, thick: number, slope = thick * 0.3): KitGeometry {
  const [x, y] = [width / 2, height / 2];
  const corners: Vec2[] = [
    [-x, -y],
    [x, -y],
    [x, y],
    [-x, y],
  ];
  return cutPlate(corners, thick, slope);
}
