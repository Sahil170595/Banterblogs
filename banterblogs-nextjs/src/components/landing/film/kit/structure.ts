import * as THREE from 'three';
import type { MaterialKey } from '../materials/keys';
import type { Assembly } from './assembly';
import { rod } from './bars';
import { box } from './box';
import type { KitGeometry } from './geometry';
import { stud } from './hardware';
import type { CopiesGroup } from './machine';
import { lerp, type Vec3 } from './maths';
import { circle, moveOutline, outline, polygon, roundRect, type CornerSpec } from './outlines';
import { Y_TO_X, Y_TO_Z, compose, rotate, stand, translate } from './placing';
import { slab } from './plate';
import { lathe } from './revolve';

// Structural parts: girders, joints, hydraulic rams, tanks. The modelling
// functions run in the worker; aimRam(), aimCable() and landing() are for rigs.

const { PI, atan2, cos, hypot, max, min, sin } = Math;

/** A frame whose +Y runs from a to b and whose +Z is the side that faces `side`; and the length from a to b. */
function frameAlong(a: Vec3, b: Vec3, side: Vec3 = [1, 0, 0]): [frame: THREE.Matrix4, length: number] {
  const start = new THREE.Vector3(...a);
  const up = new THREE.Vector3(...b).sub(start);
  const length = up.length();
  up.divideScalar(length);
  const facing = new THREE.Vector3(...side);
  facing.addScaledVector(up, -facing.dot(up)).normalize();
  const frame = new THREE.Matrix4()
    .makeBasis(new THREE.Vector3().crossVectors(up, facing), up, facing)
    .setPosition(start);
  return [frame, length];
}

export interface GirderOptions {
  /** depth at a and at b */
  startDepth?: number;
  endDepth?: number;
  /** width and thickness of the flanges, thickness of the web */
  flange?: number;
  flangeThickness?: number;
  web?: number;
  bays?: number;
  /** the way the web faces */
  side?: Vec3;
  material?: MaterialKey;
  flangeMaterial?: MaterialKey;
  /** lightening holes in the web, one to a bay */
  holes?: 'round' | 'square' | null;
  /** where the nuts along the flanges go; none without it */
  bolts?: Assembly | null;
  matrix?: THREE.Matrix4 | null;
}

/** A built-up girder from a to b: a web between two flanges, with stiffeners. Returns its frame. */
export function addGirder(
  assembly: Assembly,
  a: Vec3,
  b: Vec3,
  {
    startDepth = 0.6,
    endDepth = startDepth,
    flange = 0.4,
    flangeThickness = 0.06,
    web = 0.08,
    bays = 5,
    side = [1, 0, 0],
    material = 'forged',
    flangeMaterial = material,
    holes = 'round',
    bolts = null,
    matrix = null,
  }: GirderOptions = {},
): THREE.Matrix4 {
  const [own, length] = frameAlong(a, b, side);
  const frame = matrix ? compose(matrix, own) : own;
  const bay = length / bays;
  const depthAt = (y: number) => lerp(startDepth, endDepth, y / length);
  const cuts = holes
    ? Array.from({ length: bays }, (_, i) => {
        const y = (i + 0.5) * bay;
        const depth = depthAt(y);
        if (holes === 'round') return circle(min(depth * 0.33, bay * 0.36), 18, 0, y);
        return moveOutline(roundRect(depth * 0.6, bay * 0.6, min(depth, bay) * 0.16, { seg: 2 }), 0, y);
      })
    : [];
  const profile = polygon(
    [
      [-startDepth / 2, 0],
      [startDepth / 2, 0],
      [endDepth / 2, length],
      [-endDepth / 2, length],
    ],
    0.004,
  );
  assembly.add(slab(profile, web, 0.008, { holes: cuts }), material, compose(frame, translate(0, 0, -web / 2)));

  const taper = (startDepth - endDepth) / 2;
  const tilt = atan2(taper, length);
  const flangeBox = () => box(flangeThickness, hypot(length, taper), flange, min(0.014, flangeThickness * 0.25));
  for (const s of [-1, 1]) {
    const at = compose(frame, translate((s * (startDepth + endDepth)) / 4, length / 2, 0), rotate(0, 0, s * tilt));
    assembly.add(flangeBox(), flangeMaterial, at);
  }
  for (let i = 0; i <= bays; i++) {
    const y = min(length - 0.02, max(0.02, i * bay));
    const depth = depthAt(y);
    assembly.add(
      box(depth - flangeThickness, 0.028, flange * 0.86, 0.006),
      material,
      compose(frame, translate(0, y, 0)),
    );
    if (!bolts) continue;
    for (const s of [-1, 1]) {
      for (const across of [-0.3, 0.3]) {
        const at = stand([s * (depth / 2 + flangeThickness / 2), y + 0.05, across * flange], [s, 0, 0]);
        bolts.add(stud(0.017), 'machined', compose(frame, at));
      }
    }
  }
  return frame;
}

export interface ClevisOptions {
  /** radius of the eyes */
  r?: number;
  /** distance between the outer faces of the cheeks */
  width?: number;
  height?: number;
  /** thickness of a cheek */
  cheek?: number;
}

/** A clevis: two cheeks and a cross pin with nuts. Stands on z = 0 and faces +Z, its pin along X. */
export function addClevis(
  assembly: Assembly,
  matrix: THREE.Matrix4,
  { r = 0.12, width = 0.3, height = 0.2, cheek = 0.07 }: ClevisOptions = {},
): void {
  const eye: CornerSpec[] = [
    [-r * 1.25, 0, 0.004],
    [r * 1.25, 0, 0.004],
    [r, height + r, r * 0.98],
    [-r, height + r, r * 0.98],
  ];
  const plate = slab(outline(eye, { seg: 5 }), cheek, 0.01);
  const upright = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(1, 0, 0),
  );
  for (const s of [-1, 1]) {
    assembly.add(plate, 'forged', compose(matrix, upright, translate(0, 0, (s * width) / 2 - cheek / 2)));
  }
  const reach = width * 0.78;
  const pin: CornerSpec[] = [
    [0, -reach, 0.01],
    [r * 0.5, -reach, 0.01],
    [r * 0.5, reach, 0.01],
    [0, reach, 0.01],
  ];
  assembly.add(lathe(pin, { seg: 14, support: 0 }), 'machined', compose(matrix, translate(0, 0, height), Y_TO_X));
}

export interface RamOptions {
  r?: number;
  /** length of the cylinder, and how far the rod comes out */
  length?: number;
  stroke?: number;
}

/** A hydraulic ram along +Z in two groups: the cylinder from its foot, and a rod that ends at 0 of its own frame. Aim both with aimRam(). */
export function addRam(
  cylinder: Assembly,
  rods: Assembly,
  { r = 0.07, length = 0.8, stroke = 0.8 }: RamOptions = {},
): void {
  const turnedBar = (profile: readonly (readonly [number, number])[]) =>
    lathe(
      profile.map(([radius, z]): CornerSpec => [radius, z, r * 0.1]),
      { seg: 16, support: 0, fseg: 2 },
    );
  const barrel = turnedBar([
    [0, -r],
    [r * 0.7, -r],
    [r * 0.7, 0],
    [r * 1.12, 0],
    [r * 1.12, length * 0.07],
    [r, length * 0.09],
    [r, length * 0.9],
    [r * 1.2, length * 0.92],
    [r * 1.2, length],
    [r * 0.62, length],
    [0, length],
  ]);
  const collar = turnedBar([
    [r * 1.03, length * 0.3],
    [r * 1.1, length * 0.31],
    [r * 1.1, length * 0.34],
    [r * 1.03, length * 0.35],
  ]);
  cylinder.add(barrel, 'forged', Y_TO_Z);
  cylinder.add(collar, 'copper', Y_TO_Z);
  cylinder.add(rod([r * 1.25, 0, length * 0.1], [r * 1.25, 0, length * 0.86], r * 0.16, 6), 'copper');
  rods.add(
    turnedBar([
      [0, -stroke],
      [r * 0.55, -stroke],
      [r * 0.55, -r * 1.4],
      [r * 0.85, -r * 1.2],
      [r * 0.85, r * 0.6],
      [0, r * 0.6],
    ]),
    'machined',
    Y_TO_Z,
  );
}

const between = (from: Vec3, to: Vec3): Vec3 => [to[0] - from[0], to[1] - from[1], to[2] - from[2]];

/** Puts ram `index` between two points. */
export function aimRam(cylinder: CopiesGroup, rods: CopiesGroup, index: number, from: Vec3, to: Vec3): void {
  const direction = between(from, to);
  cylinder.setMatrixAt(index, stand(from, direction));
  rods.setMatrixAt(index, stand(to, direction));
}

/** Stretches cable `index`, modelled 1 thick and 1 long along +Z, between two points. */
export function aimCable(cables: CopiesGroup, index: number, from: Vec3, to: Vec3, radius: number): void {
  const direction = between(from, to);
  cables.setMatrixAt(index, stand(from, direction, 0, [radius, radius, hypot(...direction)]));
}

/** A closed turned part: [radius, height, fillet?] round its section. */
export const turned = (profile: readonly CornerSpec[], seg = 64, fillet = 0.014): KitGeometry =>
  lathe(
    profile.map(([radius, height, own]): CornerSpec => [radius, height, own ?? fillet]),
    { seg, closed: true, support: 0, fseg: 2 },
  );

/** A pressure tank with domed ends, along +Y about its middle. */
export function tank(r: number, length: number, seg = 36): KitGeometry {
  const STEPS = 6;
  const FILLET = 0.001;
  /** how far a dome bulges, as a share of the radius */
  const DOME = 0.55;
  const dome = Array.from({ length: STEPS }, (_, i) => {
    const angle = (((i + 1) / STEPS) * PI) / 2;
    return { radius: r * sin(angle), rise: r * DOME * (1 - cos(angle)) };
  });
  const profile: CornerSpec[] = [
    [0, -length / 2],
    ...dome.map(({ radius, rise }): CornerSpec => [radius, -length / 2 + rise, FILLET]),
    ...[...dome].reverse().map(({ radius, rise }): CornerSpec => [radius, length / 2 - rise, FILLET]),
    [0, length / 2],
  ];
  return lathe(profile, { seg, support: 0, r: FILLET });
}

/** How a heavy thing lands: a slow start, it arrives still moving, one small rebound, rest. 0 at 0, 1 at 1. */
export function landing(x: number, bounce = 0.02): number {
  const ARRIVES = 0.8;
  if (x >= 1) return 1;
  if (x <= 0) return 0;
  const s = x / ARRIVES;
  if (s < 1) return (1 - cos(PI * 0.9 * s)) / (1 - cos(PI * 0.9));
  return 1 - bounce * sin(((x - ARRIVES) / 0.2) * PI) * (1 - (x - ARRIVES) / 0.2);
}
