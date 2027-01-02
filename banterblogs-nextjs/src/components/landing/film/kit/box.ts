import * as THREE from 'three';
import { kitGeometry, type KitGeometry } from './geometry';

// The cheap box: 48 vertices, 44 triangles, all twelve edges chamfered. Most
// of every machine is made of it, so its topology is worked out once.

const { min } = Math;

interface BoxVertex {
  /** the axis its face looks along */
  axis: number;
  /** which corner of the box, -1 or 1 on each axis */
  corner: [number, number, number];
  edge: 0 | 1;
}

const SIDES = [-1, 1] as const;

/** Six faces with flat shading first, then the same corners again with worn edges for the chamfers. */
function boxTopology(): { vertices: BoxVertex[]; index: Uint32Array } {
  const vertices: BoxVertex[] = [];
  const cornerOf = (axis: number, along: number, a: number, b: number) => {
    const corner: [number, number, number] = [0, 0, 0];
    corner[axis] = along;
    corner[(axis + 1) % 3] = a;
    corner[(axis + 2) % 3] = b;
    return corner;
  };
  for (const edge of [0, 1] as const) {
    for (let axis = 0; axis < 3; axis++) {
      for (const s of SIDES)
        for (const a of SIDES) for (const b of SIDES) vertices.push({ axis, corner: cornerOf(axis, s, a, b), edge });
    }
  }
  const bit = (side: number) => (side > 0 ? 1 : 0);
  const idOf = (edge: 0 | 1, axis: number, corner: readonly number[]) =>
    edge * 24 + axis * 8 + bit(corner[axis]) * 4 + bit(corner[(axis + 1) % 3]) * 2 + bit(corner[(axis + 2) % 3]);

  // a box with a chamfer of a fifth of its half size, only to find out which way each triangle must turn
  const CHAMFER = 0.2;
  const positionOf = ({ axis, corner }: BoxVertex) =>
    new THREE.Vector3(...(corner.map((s, k) => s * (k === axis ? 1 : 1 - CHAMFER)) as [number, number, number]));
  const index: number[] = [];
  const triangle = (a: number, b: number, c: number) => {
    const [p, q, r] = [a, b, c].map((i) => positionOf(vertices[i]));
    const facing = q.sub(p).cross(r.sub(p));
    const outward = new THREE.Vector3();
    for (const i of [a, b, c]) {
      const { axis, corner } = vertices[i];
      outward.setComponent(axis, outward.getComponent(axis) + corner[axis]);
    }
    if (facing.dot(outward) >= 0) index.push(a, b, c);
    else index.push(a, c, b);
  };
  const quad = (a: number, b: number, c: number, d: number) => {
    triangle(a, b, c);
    triangle(b, d, c);
  };
  for (let axis = 0; axis < 3; axis++) {
    for (const s of SIDES) {
      const [a, b, c, d] = SIDES.flatMap((u) => SIDES.map((v) => idOf(0, axis, cornerOf(axis, s, u, v))));
      quad(a, b, c, d);
    }
  }
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const a of SIDES) {
      for (const b of SIDES) {
        const [low, high] = SIDES.map((s) => cornerOf(axis, s, a, b));
        quad(idOf(1, u, low), idOf(1, u, high), idOf(1, v, low), idOf(1, v, high));
      }
    }
  }
  for (const x of SIDES) {
    for (const y of SIDES) {
      for (const z of SIDES) triangle(idOf(1, 0, [x, y, z]), idOf(1, 1, [x, y, z]), idOf(1, 2, [x, y, z]));
    }
  }
  return { vertices, index: new Uint32Array(index) };
}

const TOPOLOGY = boxTopology();
const WIDEST_CHAMFER = 0.014;

/** A chamfered box centred on the origin. */
export function box(
  width: number,
  height: number,
  depth: number,
  chamfer = min(WIDEST_CHAMFER, min(width, height, depth) * 0.2),
): KitGeometry {
  const half = [width / 2, height / 2, depth / 2];
  const count = TOPOLOGY.vertices.length;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const kit = new Float32Array(count * 4);
  TOPOLOGY.vertices.forEach(({ axis, corner, edge }, i) => {
    for (let j = 0; j < 3; j++) position[i * 3 + j] = corner[j] * (j === axis ? half[j] : half[j] - chamfer);
    normal[i * 3 + axis] = corner[axis];
    uv[i * 2] = position[i * 3 + (axis === 0 ? 2 : 0)];
    uv[i * 2 + 1] = position[i * 3 + (axis === 1 ? 2 : 1)];
    kit[i * 4] = 1;
    kit[i * 4 + 1] = edge;
  });
  return kitGeometry(position, normal, uv, kit, TOPOLOGY.index);
}
