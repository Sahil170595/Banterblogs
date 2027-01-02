import * as THREE from 'three';
import { segments } from './detail';
import { MeshBuilder, markThin, type KitGeometry } from './geometry';
import type { Vec3 } from './maths';
import { arcLengths, circle, type Outline } from './outlines';

// Tubes, cables and anything else drawn along a path.

const { abs, ceil, cos, max, min, sin, tan } = Math;

export type PointLike = THREE.Vector3 | Vec3;
export const toVector = (p: PointLike): THREE.Vector3 =>
  p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(...p);

/** A bend gentler than this (radians) stays a corner. */
const STRAIGHT = 0.02;
/** Radians of a bend to one segment. */
const BEND_STEP = 0.2;
const SMOOTH_PATH_LEAST = 4;

/** Cuts every leg of a polyline into pieces no longer than `step`. */
function resample(points: readonly THREE.Vector3[], step: number): THREE.Vector3[] {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const pieces = max(1, ceil(points[i].distanceTo(points[i - 1]) / step));
    for (let k = 1; k <= pieces; k++) out.push(points[i - 1].clone().lerp(points[i], k / pieces));
  }
  return out;
}

/** A polyline whose corners are circular bends, like bent tube. step 0 leaves the straight legs whole. */
function bentPath(corners: readonly PointLike[], bend: number, step: number): THREE.Vector3[] {
  const points = corners.map(toVector);
  const out = [points[0].clone()];
  for (let i = 1; i < points.length - 1; i++) {
    const before = points[i].clone().sub(points[i - 1]);
    const after = points[i + 1].clone().sub(points[i]);
    const lengthBefore = before.length();
    const lengthAfter = after.length();
    before.divideScalar(lengthBefore);
    after.divideScalar(lengthAfter);
    const turn = before.angleTo(after);
    if (turn < STRAIGHT) {
      out.push(points[i].clone());
      continue;
    }
    const reach = min(bend * tan(turn / 2), lengthBefore * 0.49, lengthAfter * 0.49);
    const radius = reach / tan(turn / 2);
    const start = points[i].clone().addScaledVector(before, -reach);
    const side = after.clone().addScaledVector(before, -before.dot(after)).normalize();
    const centre = start.clone().addScaledVector(side, radius);
    const count = max(2, segments(turn / BEND_STEP));
    for (let k = 0; k <= count; k++) {
      const a = (turn * k) / count;
      out.push(
        centre
          .clone()
          .addScaledVector(side, -cos(a) * radius)
          .addScaledVector(before, sin(a) * radius),
      );
    }
  }
  out.push(points[points.length - 1].clone());
  return step ? resample(out, step) : out;
}

/** A smooth hanging or routed curve through the points. */
function smoothPath(points: readonly PointLike[], step: number): THREE.Vector3[] {
  const curve = new THREE.CatmullRomCurve3(points.map(toVector), false, 'centripetal');
  return curve.getSpacedPoints(max(SMOOTH_PATH_LEAST, segments(curve.getLength() / step)));
}

/** Wear of an end cap: a cut end is a little brighter than the bar. */
const CAP_EDGE = 0.3;

/** The section carried along the points without twisting, its ends closed. `up` is where the section's x starts out. */
export function sweep(
  section: Outline,
  points: readonly THREE.Vector3[],
  { up }: { up?: THREE.Vector3 } = {},
): KitGeometry {
  const last = points.length - 1;
  const tangents = points.map((_, i) =>
    points[min(i + 1, last)]
      .clone()
      .sub(points[max(i - 1, 0)])
      .normalize(),
  );
  const sideways = () => (abs(tangents[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0));
  const normal = up ? up.clone() : sideways();
  normal.addScaledVector(tangents[0], -normal.dot(tangents[0])).normalize();
  const round = arcLengths(section);
  const turn = new THREE.Quaternion();
  const builder = new MeshBuilder();
  let along = 0;
  const rows = points.map((p, i) => {
    const tangent = tangents[i];
    if (i > 0) {
      along += p.distanceTo(points[i - 1]);
      turn.setFromUnitVectors(tangents[i - 1], tangent);
      normal.applyQuaternion(turn);
    }
    const across = tangent.clone().cross(normal);
    const row: number[] = [];
    for (let j = 0; j <= section.length; j++) {
      const c = section[j % section.length];
      const v = j === section.length ? round[round.length - 1] * (1 + 1 / section.length) : round[j];
      row.push(
        builder.vertex(
          p.x + (normal.x * c.x + across.x * c.y),
          p.y + (normal.y * c.x + across.y * c.y),
          p.z + (normal.z * c.x + across.z * c.y),
          normal.x * c.nx + across.x * c.ny,
          normal.y * c.nx + across.y * c.ny,
          normal.z * c.nx + across.z * c.ny,
          along,
          v,
          c.edge,
        ),
      );
    }
    return row;
  });
  for (let j = 0; j + 1 < rows.length; j++) builder.strip(rows[j], rows[j + 1]);
  for (const [row, facing, t] of [
    [rows[0], -1, tangents[0]],
    [rows[last], 1, tangents[last]],
  ] as const) {
    const base = builder.vertexCount;
    section.forEach((c, j) => {
      const [x, y, z] = builder.positionOf(row[j]);
      builder.vertex(x, y, z, t.x * facing, t.y * facing, t.z * facing, c.x, c.y, CAP_EDGE);
    });
    const contour = section.map((c) => new THREE.Vector2(c.x, c.y));
    for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      builder.triangle(base + a, base + b, base + d);
    }
  }
  return builder.build();
}

export interface PipeOptions {
  r?: number;
  /** radius of its bends */
  bend?: number;
  /** sides of the tube */
  radial?: number;
  /** a smooth cable instead of a bent tube */
  soft?: boolean;
  /** longest straight piece; 0 leaves straight legs whole */
  step?: number;
}

export function pipe(
  points: readonly PointLike[],
  { r = 0.03, bend = r * 4, radial = 14, soft = false, step = r * 5 }: PipeOptions = {},
): KitGeometry {
  return markThin(sweep(circle(r, radial), soft ? smoothPath(points, step) : bentPath(points, bend, step)), r);
}
