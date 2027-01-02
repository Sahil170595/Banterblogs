import * as THREE from 'three';
import { segments } from './detail';
import { MeshBuilder, type KitGeometry } from './geometry';
import { TAU, lerp } from './maths';
import { arcLengths, insetPoint, outline, type CornerSpec, type Outline, type OutlinePoint } from './outlines';
import { bevelRows, strongerEdge } from './plate';

// Solids that turn about +Y.

const { abs, cos, hypot, max, min, sin } = Math;

export interface LatheOptions {
  /** segments round the axis */
  seg?: number;
  /** fillet radius of the corners that state none, and the segments of a fillet */
  r?: number;
  fseg?: number;
  support?: number;
  /** the profile is a loop that does not touch the axis */
  closed?: boolean;
}

/** The profile's normals point away from the axis whichever way it was drawn. */
function faceOutward(profile: Outline): void {
  let across = 0;
  for (let i = 0; i + 1 < profile.length; i++) across += profile[i].nx * (profile[i + 1].y - profile[i].y);
  if (across >= 0) return;
  for (const p of profile) {
    p.nx *= -1;
    p.ny *= -1;
    p.edge *= -1;
  }
}

/** A turned solid. The profile is [radius, y, fillet?] from the axis at the bottom round to the axis at the top. */
export function lathe(
  profile: readonly CornerSpec[],
  { seg = 72, r = 0.01, support = r * 1.5, closed = false, fseg = 3 }: LatheOptions = {},
): KitGeometry {
  const shape = outline(profile, { r, seg: fseg, closed, support });
  if (!closed) faceOutward(shape);
  const along = arcLengths(shape);
  const count = segments(seg, 8);
  const widest = max(...shape.map((p) => p.x));
  const builder = new MeshBuilder();
  const rows = shape.map((p, j) => {
    const row: number[] = [];
    for (let i = 0; i <= count; i++) {
      const a = (i / count) * TAU;
      const [c, s] = [cos(a), sin(a)];
      row.push(builder.vertex(p.x * c, p.y, p.x * s, p.nx * c, p.ny, p.nx * s, a * widest, along[j], p.edge));
    }
    return row;
  });
  for (let j = 0; j + 1 < rows.length; j++) builder.strip(rows[j], rows[j + 1]);
  if (closed) builder.strip(rows[rows.length - 1], rows[0]);
  return builder.build();
}

export interface RingOptions {
  radius?: number;
  /** from this angle to that one; the whole circle if left out */
  a0?: number;
  a1?: number;
  seg?: number;
  bevel?: number;
  bseg?: number;
  support?: number;
}

/** One cross-section of a ring. */
interface Station {
  angle: number;
  inset: number;
  /** how far the surface has turned from the side towards the end cap, and which end that is */
  tilt: number;
  end: -1 | 0 | 1;
  edge: number;
}

/** A section (x outward, y along the axis) swept about +Y, with beveled and capped ends if it is not a whole circle. */
export function ring(
  section: Outline,
  { radius = 1, a0 = 0, a1 = TAU, seg = 48, bevel = 0.012, bseg = 3, support = bevel * 1.6 }: RingOptions = {},
): KitGeometry {
  const whole = abs(a1 - a0 - TAU) < 1e-6;
  const stations = ringStations(whole, { radius, a0, a1, seg, bevel, bseg, support });
  const along = arcLengths(section);
  const total = along[along.length - 1];
  const last = section[section.length - 1];
  const builder = new MeshBuilder();
  const place = (p: OutlinePoint, station: Station) => {
    const [x, y] = insetPoint(p, station.inset);
    return [radius + x, y];
  };
  const rows = stations.map((station) => {
    const side = cos(station.tilt);
    const end = sin(station.tilt) * station.end;
    const c = cos(station.angle);
    const s = sin(station.angle);
    const row: number[] = [];
    for (let i = 0; i <= section.length; i++) {
      const p = section[i % section.length];
      const [r, y] = place(p, station);
      const v = i === section.length ? total + hypot(p.x - last.x, p.y - last.y) : along[i];
      const u = (station.angle - a0) * radius;
      const [nx, nz] = [p.nx * side * c - end * s, p.nx * side * s + end * c];
      row.push(builder.vertex(r * c, y, r * s, nx, p.ny * side, nz, u, v, strongerEdge(station.edge, p.edge * side)));
    }
    return row;
  });
  for (let j = 0; j + 1 < rows.length; j++) builder.strip(rows[j], rows[j + 1]);
  if (!whole) {
    for (const [station, facing] of [
      [stations[0], -1],
      [stations[stations.length - 1], 1],
    ] as const) {
      const base = builder.vertexCount;
      const cap = section.map((p) => {
        const [r, y] = place(p, station);
        return new THREE.Vector2(r, y);
      });
      const [c, s] = [cos(station.angle), sin(station.angle)];
      for (const p of cap) builder.vertex(p.x * c, p.y, p.x * s, -s * facing, 0, c * facing, p.x, p.y);
      for (const [a, b, d] of THREE.ShapeUtils.triangulateShape([...cap], [])) {
        builder.triangle(base + a, base + b, base + d);
      }
    }
  }
  return builder.build();
}

function ringStations(whole: boolean, options: Required<RingOptions>): Station[] {
  const { radius, a0, a1, seg, bevel, bseg, support } = options;
  const count = segments(seg, 3);
  const between = (from: number, to: number, i: number): Station => ({
    angle: lerp(from, to, i / count),
    inset: 0,
    tilt: 0,
    end: 0,
    edge: 0,
  });
  if (whole) return Array.from({ length: count + 1 }, (_, i) => between(a0, a1, i));
  const perUnit = 1 / radius;
  const rows = bevelRows(bevel, bseg, support);
  const end = (row: (typeof rows)[number], side: -1 | 1): Station => ({
    angle: side < 0 ? a0 + row.drop * perUnit : a1 - row.drop * perUnit,
    inset: row.inset,
    tilt: row.angle,
    end: side,
    edge: row.edge,
  });
  const first = a0 + (bevel + support) * perUnit;
  const last = a1 - (bevel + support) * perUnit;
  return [
    ...[...rows].reverse().map((row) => end(row, -1)),
    ...Array.from({ length: count - 1 }, (_, i) => between(first, last, i + 1)),
    ...rows.map((row) => end(row, 1)),
  ];
}

/** A plain hoop: `thick` outward from `radius`, `wide` along the axis. */
export const band = (radius: number, thick: number, wide: number, options: RingOptions = {}): KitGeometry =>
  ring(
    outline(
      [
        [0, -wide / 2],
        [thick, -wide / 2],
        [thick, wide / 2],
        [0, wide / 2],
      ],
      { r: min(thick, wide) * 0.18, seg: 2 },
    ),
    { radius, seg: 64, bevel: 0.01, bseg: 1, support: 0, ...options },
  );
