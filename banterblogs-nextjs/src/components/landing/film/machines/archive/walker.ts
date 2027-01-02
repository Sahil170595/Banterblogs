import * as THREE from 'three';
import { HALF_PI, TAU, clamp01, ease, flagsOf, lerp, span, type CopiesGroup, type PartGroup } from '../../kit';
import type { MachineMaterials } from '../../materials/machineMaterials';

// Somebody who walks between the plates of the archive, away from the viewer
// and back. They keep to the edge of a plate, beside the gap, where the light
// at the side of the next one is behind them and no title is. Where they are
// follows from the time alone.

const { PI, abs, cos, max, min, round, sin } = Math;

/** Of somebody who is 1.78 m tall: metres a second, in a round of both legs, and from the ground to the hip. */
const PACE = 1.15;
const ROUND = 1.42;
const HIP = 0.9;
/** radians a leg swings to either side, how far apart the feet are, and how high one is lifted on its way forward */
const SWING = 0.4;
const APART = 0.085;
const LIFTED = 0.055;
/** metres the body sinks while both feet are down */
const SINKS = 0.055;
const TALL = 1.78;

/** Seconds to turn round, and the share of the way that they take to get going, and to stop. */
const TURN = 1.6;
const STARTS = 0.035;
/** They are on their way out at this moment, this far along it: the still pictures are taken then. */
const SEEN = { time: 12, share: 0.045 };

/** How far off the edge of their plate they walk. */
const FROM_EDGE = 0.13;

export interface Stroll {
  /** 0 where it begins, near the viewer, to 1 at the far end */
  along: number;
  /** radians: 0 away from the viewer, PI towards */
  facing: number;
  /** how fast, against their pace, and how far through the round of both legs (radians) */
  pace: number;
  step: number;
}

/** 0 to 1 at one speed, but for the start and the end. */
const going = (x: number): number => {
  const even = 1 / (1 - STARTS);
  if (x < STARTS) return (even * x * x) / (2 * STARTS);
  if (x > 1 - STARTS) return 1 - (even * (1 - x) ** 2) / (2 * STARTS);
  return even * (x - STARTS / 2);
};

/** Where they are on a way of so many metres. */
export function strollAt(time: number, metres: number): Stroll {
  const walk = metres / PACE / (1 - STARTS);
  const half = walk + TURN;
  const since = time - SEEN.time + SEEN.share * walk;
  const inRound = ((since % (2 * half)) + 2 * half) % (2 * half);
  const isBack = inRound >= half;
  const now = isBack ? inRound - half : inRound;
  const x = clamp01(now / walk);
  const gone = going(x);
  return {
    along: isBack ? 1 - gone : gone,
    facing: (isBack ? PI : 0) + PI * span(now, walk, half, ease.sine),
    pace: clamp01(min(x, 1 - x) / STARTS),
    step: (TAU * gone * metres) / ROUND,
  };
}

/** Whoever walks over the plates. */
export interface Person {
  /** the plate they were on in the last picture, and what they fill, in its frame */
  readonly plate: number;
  readonly body: THREE.Box3;
  /** the plates they walk over */
  readonly path: readonly number[];
  /** how much of them is on one of those at this time, 0 to 1 */
  shareOn(plate: number, time: number): number;
}

/** The edge of a column of plates that somebody walks along: the right one, or the left. */
export interface Aisle {
  column: number;
  side: 1 | -1;
}

/** What the person fills of the air above their plate, half as wide and as deep. */
const PERSON_HALF = { x: 0.13, z: 0.1 };

/** How tall they are, half as wide and as long as a plate, and from one row to the next. */
interface Sizes {
  height: number;
  half: readonly [across: number, along: number];
  pitch: number;
}

/** How much of them is on the row that is nearest to a place: all, but where they step over the gap. */
const STEPS_OVER = 0.1;

const near = new THREE.Matrix4();
const next = new THREE.Matrix4();
const at = [new THREE.Vector3(), new THREE.Vector3()];
const turned = [new THREE.Quaternion(), new THREE.Quaternion()];
const size = new THREE.Vector3();
const leg = new THREE.Matrix4();
const part = new THREE.Matrix4();

export class Walker implements Person {
  path: readonly number[] = [];
  readonly body = new THREE.Box3();
  private side: Aisle['side'] = 1;
  /** where they stand: the row, and in the frame of its plate */
  private row = 0;
  private readonly place = new THREE.Vector3();
  readonly root = new THREE.Group();
  private readonly scale: number;

  constructor(
    materials: MachineMaterials,
    private readonly figure: PartGroup,
    private readonly legs: CopiesGroup,
    private readonly sizes: Sizes,
  ) {
    this.scale = sizes.height / TALL;
    this.root.name = 'walker';
    this.root.matrixAutoUpdate = false;
    this.root.add(figure, shadowOf(materials));
  }

  /** The plates they walk over, from the nearest on, and along which edge. */
  keepTo(path: readonly number[], side: Aisle['side']): void {
    this.path = path;
    this.side = side;
  }

  get plate(): number {
    return this.path[this.row] ?? -1;
  }

  shareOn(plate: number, time: number): number {
    const row = this.path.indexOf(plate);
    if (row < 0) return 0;
    return 1 - span(abs(row - this.wayAt(time).q), 0.5 - STEPS_OVER, 0.5 + STEPS_OVER);
  }

  /** q: how far they are from the middle of the nearest plate, in rows. */
  private wayAt(time: number) {
    const { half, pitch } = this.sizes;
    // from just inside the near edge of the first plate to the middle of the last
    const [from, to] = [-(half[1] - 4 * FROM_EDGE) / pitch, this.path.length - 1];
    const stroll = strollAt(time, ((to - from) * pitch) / this.scale);
    return { stroll, q: lerp(from, to, stroll.along) };
  }

  /** plateAt: where one of the plates stands, its lean taken out. pitch: from one row to the next, now. */
  update(time: number, plateAt: (plate: number, out: THREE.Matrix4) => void, pitch: number): void {
    const { path, sizes } = this;
    this.root.visible = path.length > 0;
    if (!path.length) return;
    const { stroll, q } = this.wayAt(time);
    const row = max(0, round(q));
    const other = q > row ? row + 1 : row - 1;
    plateAt(path[row], near);
    const x = this.side * (sizes.half[0] - FROM_EDGE);
    this.row = row;
    this.place.set(x, 0, (row - q) * pitch);
    this.body.min.set(x - PERSON_HALF.x, 0, this.place.z - PERSON_HALF.z);
    this.body.max.set(x + PERSON_HALF.x, sizes.height, this.place.z + PERSON_HALF.z);
    at[0].copy(this.place).applyMatrix4(near);
    near.decompose(at[1], turned[0], size);
    const share = other in path ? 0.5 * span(abs(q - row), 0.5 - STEPS_OVER, 0.5, ease.in) : 0;
    if (share) {
      plateAt(path[other], next);
      next.decompose(at[1], turned[1], size);
      at[1].set(x, 0, (other - q) * pitch).applyMatrix4(next);
      at[0].lerp(at[1], share);
      turned[0].slerp(turned[1], share);
    }
    this.root.matrix.makeRotationFromQuaternion(turned[0]).setPosition(at[0]);
    this.root.matrixWorldNeedsUpdate = true;
    this.pose(stroll);
  }

  private pose({ facing, pace, step }: Stroll): void {
    const { figure, legs, scale } = this;
    // the figure looks along +Z, which is towards the viewer
    figure.rotation.y = PI - facing;
    figure.position.y = -scale * SINKS * pace * abs(sin(step));
    for (const side of [0, 1]) {
      const phase = step + PI * side;
      const swing = SWING * pace * sin(phase);
      const lift = LIFTED * pace * max(0, cos(phase));
      leg.makeTranslation((side ? 1 : -1) * APART * scale, (HIP + lift) * scale, 0).multiply(part.makeRotationX(-swing)).multiply(part.makeTranslation(0, -HIP * scale, 0));
      legs.setMatrixAt(side, leg);
    }
  }
}

/** It lies towards the viewer whichever way they walk: the light is behind them. */
function shadowOf(materials: MachineMaterials): THREE.Mesh {
  const lying = new THREE.PlaneGeometry(0.62, 1.5).rotateX(-HALF_PI).scale(1, 1, -1).translate(0, 0.006, 0.72);
  const mesh = new THREE.Mesh(lying, materials.plateShadow());
  mesh.renderOrder = 3;
  flagsOf(mesh).noOcclusion = true;
  return mesh;
}
