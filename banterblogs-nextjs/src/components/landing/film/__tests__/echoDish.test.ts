import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { setDetail, type Detail } from '../kit';
import { build } from '../machines/echo';
import { HINGE } from '../machines/echo/dishParts';

// A petal of Echo's dish from so near that the picture shows how it is made: the
// camera goes by half a dish's width behind it.

const PETALS = 16;
/** The rim's outer edge, and how far its flanges and sleeves may stand out of it. */
const RIM = 1.0155;
const JOINT = 0.0055;

/** The triangles of a petal in one material or in all, three corners each. */
function trianglesOf(detail: Detail, only?: string): THREE.Vector3[][] {
  setDetail(detail);
  const { petal } = build({ detail, counts: { reports: 1, measurements: 1 } });
  return petal
    .geometries()
    .filter(([material]) => !only || material === only)
    .flatMap(([, { index, attributes }]) => {
      const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(attributes.position, index!.getX(i));
      return Array.from({ length: index!.count / 3 }, (_, i) => [corner(i * 3), corner(i * 3 + 1), corner(i * 3 + 2)]);
    });
}

/** How far from the dish's axis its outline lies, in directions all across the petal. */
function outline(triangles: THREE.Vector3[][]): number[] {
  const LOOKS = 240;
  const half = Math.PI / PETALS;
  const edges = triangles
    .flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]])
    .map((edge) => edge.map(({ x, z }) => new THREE.Vector2(x + HINGE, z)))
    .filter((edge) => edge.some((p) => p.length() > 0.95));
  return Array.from({ length: LOOKS }, (_, i) => {
    const angle = half * ((2 * (i + 0.5)) / LOOKS - 1);
    const out = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
    let furthest = 0;
    for (const [a, b] of edges) {
      const [beside, other] = [out.cross(a), out.cross(b)];
      if (beside * other > 0 || beside === other) continue;
      furthest = Math.max(furthest, a.clone().lerp(b, beside / (beside - other)).dot(out));
    }
    return furthest;
  });
}

interface Opening {
  centre: THREE.Vector3;
  /** out of the part */
  out: THREE.Vector3;
  radius: number;
}

/** Where the surface of a part ends: an edge with a triangle on one side only. */
function openings(triangles: THREE.Vector3[][]): Opening[] {
  const key = ({ x, y, z }: THREE.Vector3) => [x, y, z].map((value) => Math.round(value * 1e6)).join();
  const points = new Map<string, THREE.Vector3>();
  const edges = new Map<string, [string, string] | null>();
  const pieces = new Map<string, string>();
  const rings = new Map<string, string>();
  const root = (sets: Map<string, string>, of: string): string => {
    const next = sets.get(of) ?? of;
    if (next === of) return of;
    const top = root(sets, next);
    sets.set(of, top);
    return top;
  };
  for (const triangle of triangles) {
    const keys = triangle.map(key);
    keys.forEach((corner, i) => {
      points.set(corner, triangle[i]);
      const next = keys[(i + 1) % 3];
      pieces.set(root(pieces, corner), root(pieces, next));
      const edge = [corner, next].sort().join(' ');
      edges.set(edge, edges.has(edge) ? null : [corner, next]);
    });
  }
  const middle = (keys: readonly string[]) =>
    keys.reduce((sum, of) => sum.add(points.get(of)!), new THREE.Vector3()).divideScalar(keys.length);
  const open = [...edges.values()].filter((edge) => edge !== null);
  for (const [a, b] of open) rings.set(root(rings, a), root(rings, b));
  const members = Map.groupBy(points.keys(), (of) => root(pieces, of));
  return [...Map.groupBy(open, ([a]) => root(rings, a)).values()].map((ring) => {
    const corners = [...new Set(ring.flat())];
    const centre = middle(corners);
    const out = new THREE.Vector3();
    for (const [a, b] of ring) out.add(points.get(a)!.clone().sub(centre).cross(points.get(b)!.clone().sub(centre)));
    out.normalize();
    if (centre.clone().sub(middle(members.get(root(pieces, corners[0]))!)).dot(out) < 0) out.negate();
    return { centre, out, radius: Math.max(...corners.map((of) => points.get(of)!.distanceTo(centre))) };
  });
}

/** Whether who looks into it sees nothing but the inside of a tube: no lid, and no other part that fills it. */
function isHollow({ centre, out, radius }: Opening, triangles: THREE.Vector3[][]): boolean {
  const BEFORE = 0.0015;
  const DEEP = 3;
  const WIDE = 1.5;
  const eye = centre.clone().addScaledVector(out, BEFORE);
  const aside = new THREE.Vector3(out.y, out.z, out.x).cross(out).normalize();
  const looks = [
    { ray: new THREE.Ray(eye, out.clone().negate()), far: BEFORE + DEEP * radius },
    { ray: new THREE.Ray(eye, aside), far: WIDE * radius },
  ];
  const at = new THREE.Vector3();
  return !triangles.some(([a, b, c]) =>
    looks.some(({ ray, far }) => ray.intersectTriangle(a, b, c, false, at) && at.distanceTo(eye) < far),
  );
}

describe.each<{ detail: Detail; flat: number; most: number }>([
  { detail: 1, flat: 0.0005, most: 6000 },
  { detail: 0.5, flat: 0.001, most: 2500 },
])("a petal of Echo's dish at detail $detail", ({ detail, flat, most }) => {
  const all = trianglesOf(detail);

  it('has a round rim', () => {
    const radii = outline(all);
    expect(Math.min(...radii)).toBeGreaterThan(RIM - flat);
    expect(Math.max(...radii)).toBeLessThan(RIM + JOINT);
  });

  it('has no tube that ends open in the air', () => {
    const ends = openings(trianglesOf(detail, 'steel'));
    expect(ends.length).toBeGreaterThan(0);
    expect(ends.filter((end) => isHollow(end, all)).map(({ centre }) => centre.toArray())).toEqual([]);
  });

  it('is light enough to be drawn eighty times', () => {
    expect(all.length).toBeLessThan(most);
  });
});
