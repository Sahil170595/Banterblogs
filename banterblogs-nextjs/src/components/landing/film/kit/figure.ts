import * as THREE from 'three';
import { adoptGeometry, type KitGeometry } from './geometry';
import type { Vec3 } from './maths';

// A standing person as one smooth surface, so that the silhouette holds up
// when it is a fifth of the frame. The body is a distance field in metres
// (feet on y = 0, facing +z), turned into triangles with surface nets.

const { abs, atan2, ceil, hypot, max, min, sin, sqrt } = Math;

/** Distance from a point to a body, in metres; negative inside it. */
type DistanceField = (x: number, y: number, z: number) => number;

/** Metres: the height of the person that the fields describe. */
const HEIGHT = 1.78;

/** The nearer of two distances, with the crease between them filled over `k` metres. */
const smoothMin = (a: number, b: number, k: number): number => {
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - h * h * k * 0.25;
};

/** A capsule from a to b whose radius goes from r0 to r1. squash > 1 flattens it front to back. */
const limb = (x: number, y: number, z: number, a: Vec3, b: Vec3, r0: number, r1: number, squash = 1): number => {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const px = x - a[0];
  const py = y - a[1];
  const pz = z - a[2];
  const t = max(0, min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return hypot(px - bx * t, py - by * t, (pz - bz * t) * squash) - (r0 + (r1 - r0) * t);
};

const egg = (x: number, y: number, z: number, centre: Vec3, radii: Vec3): number => {
  const q = hypot((x - centre[0]) / radii[0], (y - centre[1]) / radii[1], (z - centre[2]) / radii[2]);
  return (q - 1) * min(radii[0], radii[1], radii[2]);
};

/** An oval that narrows at the waist and flares to the hem, with a vent behind and soft folds. */
function coat(x: number, y: number, z: number): number {
  const around = atan2(x, -z);
  const hem = max(0, min(1, (1.04 - y) / 0.62));
  const waist = 1 - max(0, 1 - abs(y - 1.08) / 0.24);
  const chest = 0.022 * max(0, min(1, (y - 1.08) / 0.3)) * (y > 1.08 ? 1 : 0);
  const radius = 0.156 + 0.092 * hem ** 1.1 + chest - 0.006 * (1 - waist);
  const folds = hem * (0.011 * sin(around * 7 + 0.8) + 0.006 * sin(around * 13 + y * 5));
  let d = (hypot(x - 0.012 * hem, (z + 0.012) * 1.42) - radius - folds) * 0.8;
  d = max(d, 0.4 + 0.018 * sin(around * 3 + 0.6) - y, y - 1.4);
  // the vent, as a crease
  if (z < 0 && y < 0.88) d += max(0, 0.012 - abs(x - 0.012)) * 1.2;
  let top = limb(x, y, z, [0, 1.16, 0], [0, 1.33, -0.005], 0.15, 0.158, 1.35);
  top = smoothMin(top, limb(x, y, z, [-0.15, 1.4, -0.005], [0.15, 1.41, -0.005], 0.07, 0.07), 0.1);
  d = smoothMin(d, top, 0.05);
  d = smoothMin(d, limb(x, y, z, [-0.195, 1.385, 0], [-0.246, 1.115, -0.03], 0.068, 0.06), 0.05);
  d = smoothMin(d, limb(x, y, z, [-0.246, 1.115, -0.03], [-0.238, 0.87, 0.045], 0.059, 0.05), 0.02);
  d = smoothMin(d, limb(x, y, z, [0.195, 1.395, 0], [0.285, 1.15, 0.035], 0.068, 0.06), 0.05);
  d = smoothMin(d, limb(x, y, z, [0.285, 1.15, 0.035], [0.225, 1.0, 0.27], 0.059, 0.05), 0.02);
  // the collar, turned up: highest behind, open in front
  d = smoothMin(d, limb(x, y, z, [0, 1.45, -0.012], [0, 1.5, -0.008], 0.078, 0.07), 0.045);
  const upTo = 1.565 - 0.45 * max(0, z + 0.03);
  const wall = abs(hypot(x, (z + 0.004) * 1.08) - 0.079 - 0.12 * max(0, y - 1.48)) - 0.014;
  return smoothMin(d, max(wall, y - upTo, 1.44 - y), 0.02);
}

/** Short hair with some body to it, down to the collar behind, and the ears: a bare egg reads as a tailor's dummy. */
function hairAndEars(x: number, y: number, z: number): number {
  const around = atan2(x, -z);
  const tufts = 0.004 * sin(around * 9 + y * 60) + 0.003 * sin(around * 5 - y * 95 + 1.3);
  const crown = egg(x, y, z, [0.006, 1.706, -0.02], [0.095, 0.092, 0.108]) + tufts;
  const nape = limb(x, y, z, [0, 1.65, -0.052], [0, 1.58, -0.038], 0.056, 0.04, 0.9) + tufts;
  // none of it in the face
  const hair = max(smoothMin(crown, nape, 0.04), z - 0.03 - 0.5 * max(0, y - 1.7));
  const ears = min(
    egg(x, y, z, [-0.085, 1.655, 0.012], [0.014, 0.034, 0.022]),
    egg(x, y, z, [0.092, 1.655, 0.012], [0.014, 0.034, 0.022]),
  );
  return min(hair, ears);
}

/** The head, in its collar, joined to what is under it. */
function head(x: number, y: number, z: number): number {
  let d = smoothMin(
    limb(x, y, z, [0, 1.48, 0], [0, 1.58, 0.012], 0.053, 0.05),
    egg(x, y, z, [0.004, 1.665, 0.018], [0.074, 0.108, 0.094]),
    0.03,
  );
  d = smoothMin(d, egg(x, y, z, [0.002, 1.692, -0.012], [0.083, 0.088, 0.098]), 0.02);
  return smoothMin(d, hairAndEars(x, y, z), 0.008);
}

/** All of them but the legs: whoever walks has those apart. */
export const inCoat: DistanceField = (x, y, z) => {
  const hands = min(
    egg(x, y, z, [-0.242, 0.79, 0.06], [0.03, 0.068, 0.045]),
    egg(x, y, z, [0.225, 0.99, 0.325], [0.04, 0.028, 0.06]),
  );
  return min(coat(x, y, z), hands, head(x, y, z));
};

/** Weight on the left leg, one hand on a rail in front, the other arm down. A knee-length coat gives the outline its weight. */
const standingInCoat: DistanceField = (x, y, z) => {
  let d = min(
    limb(x, y, z, [-0.1, 0.9, 0], [-0.112, 0.48, 0.025], 0.095, 0.066),
    limb(x, y, z, [-0.112, 0.48, 0.025], [-0.118, 0.1, -0.015], 0.064, 0.046),
    limb(x, y, z, [0.1, 0.9, 0], [0.142, 0.48, 0.06], 0.095, 0.066),
    limb(x, y, z, [0.142, 0.48, 0.06], [0.178, 0.1, 0.04], 0.064, 0.046),
  );
  d = smoothMin(d, limb(x, y, z, [-0.118, 0.045, -0.05], [-0.142, 0.035, 0.13], 0.05, 0.042), 0.05);
  d = smoothMin(d, limb(x, y, z, [0.178, 0.045, 0.005], [0.225, 0.035, 0.175], 0.05, 0.042), 0.05);
  return min(d, inCoat(x, y, z));
};

/** One leg, a little bent, under the middle of the figure. */
export const walkingLeg: DistanceField = (x, y, z) => {
  const d = min(
    limb(x, y, z, [0, 0.88, 0], [0, 0.48, 0.03], 0.09, 0.066),
    limb(x, y, z, [0, 0.48, 0.03], [0, 0.1, -0.015], 0.064, 0.046),
  );
  return smoothMin(d, limb(x, y, z, [0, 0.045, -0.05], [0, 0.035, 0.14], 0.05, 0.042), 0.05);
};

/** The box a field is sampled in, metres. */
const LOW: Vec3 = [-0.42, -0.02, -0.32];
const HIGH: Vec3 = [0.44, 1.82, 0.42];
/** Blocks of this many cells far from the skin need one sample, not sixty-four. */
const BLOCK = 4;

/** A field sampled on a grid, and the grid's numbering. */
class SampledField {
  readonly size: readonly [number, number, number];
  readonly values: Float32Array;

  constructor(
    readonly field: DistanceField,
    readonly cell: number,
  ) {
    const count = (axis: 0 | 1 | 2) => ceil((HIGH[axis] - LOW[axis]) / cell) + 1;
    this.size = [count(0), count(1), count(2)];
    const [nx, ny, nz] = this.size;
    this.values = new Float32Array(nx * ny * nz);
    for (let k = 0; k < nz; k += BLOCK) {
      for (let j = 0; j < ny; j += BLOCK) {
        for (let i = 0; i < nx; i += BLOCK) this.fillBlock(i, j, k);
      }
    }
  }

  at(i: number, j: number, k: number): number {
    return i + this.size[0] * (j + this.size[1] * k);
  }

  inside(i: number, j: number, k: number): boolean {
    return this.values[this.at(i, j, k)] < 0;
  }

  private fillBlock(i0: number, j0: number, k0: number): void {
    const { cell, field } = this;
    const [nx, ny, nz] = this.size;
    const middle = field(LOW[0] + (i0 + 1.5) * cell, LOW[1] + (j0 + 1.5) * cell, LOW[2] + (k0 + 1.5) * cell);
    const far = abs(middle) > BLOCK * cell * 1.5;
    for (let k = k0; k < min(nz, k0 + BLOCK); k++) {
      for (let j = j0; j < min(ny, j0 + BLOCK); j++) {
        for (let i = i0; i < min(nx, i0 + BLOCK); i++) {
          this.values[this.at(i, j, k)] = far ? middle : field(LOW[0] + i * cell, LOW[1] + j * cell, LOW[2] + k * cell);
        }
      }
    }
  }
}

/** The eight corners of a cell, and the pairs of them that an edge joins. */
const CORNERS = Array.from({ length: 8 }, (_, c): Vec3 => [c & 1, (c >> 1) & 1, (c >> 2) & 1]);
const EDGES = CORNERS.flatMap((_, a) =>
  CORNERS.flatMap((__, b): [number, number][] => (b > a && [1, 2, 4].includes(a ^ b) ? [[a, b]] : [])),
);

interface Skin {
  position: number[];
  normal: number[];
  /** the vertex of each cell the surface runs through, -1 for the others */
  vertexOf: Int32Array;
}

/** One vertex for every cell the surface runs through, at the middle of where it crosses the edges. */
function placeVertices(sampled: SampledField): Skin {
  const { cell, field, values } = sampled;
  const [nx, ny, nz] = sampled.size;
  const skin: Skin = { position: [], normal: [], vertexOf: new Int32Array(values.length).fill(-1) };
  const steps = CORNERS.map((c) => sampled.at(...c));
  const v = new Float64Array(8);
  const reach = cell * 0.7;
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const origin = sampled.at(i, j, k);
        let inside = 0;
        for (let c = 0; c < 8; c++) if ((v[c] = values[origin + steps[c]]) < 0) inside++;
        if (inside === 0 || inside === 8) continue;
        const sum = [0, 0, 0];
        let crossings = 0;
        for (const [a, b] of EDGES) {
          if (v[a] < 0 === v[b] < 0) continue;
          const t = v[a] / (v[a] - v[b]);
          for (let axis = 0; axis < 3; axis++)
            sum[axis] += CORNERS[a][axis] + (CORNERS[b][axis] - CORNERS[a][axis]) * t;
          crossings++;
        }
        if (!crossings) continue;
        const x = LOW[0] + (i + sum[0] / crossings) * cell;
        const y = LOW[1] + (j + sum[1] / crossings) * cell;
        const z = LOW[2] + (k + sum[2] / crossings) * cell;
        skin.vertexOf[origin] = skin.position.length / 3;
        skin.position.push(x, y, z);
        const gx = field(x + reach, y, z) - field(x - reach, y, z);
        const gy = field(x, y + reach, z) - field(x, y - reach, z);
        const gz = field(x, y, z + reach) - field(x, y, z - reach);
        const length = sqrt(gx * gx + gy * gy + gz * gz) || 1;
        skin.normal.push(gx / length, gy / length, gz / length);
      }
    }
  }
  return skin;
}

/** Joins the vertices round every edge of the grid that the surface crosses. */
function joinVertices(sampled: SampledField, { vertexOf }: Skin): number[] {
  const [nx, ny, nz] = sampled.size;
  const index: number[] = [];
  const at = (i: number, j: number, k: number) => vertexOf[sampled.at(i, j, k)];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const here = sampled.inside(i, j, k);
        if (here !== sampled.inside(i + 1, j, k))
          quad(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k), !here);
        if (here !== sampled.inside(i, j + 1, k))
          quad(at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1), !here);
        if (here !== sampled.inside(i, j, k + 1))
          quad(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k), !here);
      }
    }
  }
  return index;
}

/** `height` in scene units; `cell` is the grid step in metres: 0.014 for a close shot, 0.03 for a speck. */
export function figure(height = 0.55, cell = 0.014, field: DistanceField = standingInCoat): KitGeometry {
  const sampled = new SampledField(field, cell);
  const skin = placeVertices(sampled);
  const size = height / HEIGHT;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      skin.position.map((x) => x * size),
      3,
    ),
  );
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(skin.normal, 3));
  geometry.setIndex(joinVertices(sampled, skin));
  return adoptGeometry(geometry);
}
