import * as THREE from 'three';
import type { ActId } from '../../acts';
import { thisSite } from '../acts';
import type { HallKey } from '../acts/thisSite';
import type { ByShape, CameraKey } from '../acts/scene';
import { TAU, trackAll, type Key } from '../kit';
import { aroundHole, orbitPlace, type OrbitPlace } from './orbit';
import { TIMELINE, timedAct, type TimedAct } from './timeline';

// One continuous camera path from every act's keys. It is kept in cylinder
// coordinates about the hole, so that moves between machines swing round it.

const { PI, atan, atan2, hypot, max, min, round, sin, tan } = Math;
const { degToRad, radToDeg } = THREE.MathUtils;

/** A frame narrower than this uses the portrait keys. */
const PORTRAIT_ASPECT = 0.8;
/** Between that and this the lens widens, to keep what the landscape frame shows. */
const WIDE_ASPECT = 1.55;
/** A frame narrower than this is taller than the portrait keys were framed for. */
const TALLEST_ASPECT = 0.46;
/** An upright frame at least this wide is a tablet's; a narrower one is a phone's, with words over its lower half. */
const TABLET_ASPECT = 0.6;
/** Degrees the lens is never widened beyond, and how much of the lost width it wins back in landscape. */
const WIDEST = { portrait: 96, landscape: 80 };
const WIDENING = 0.8;

/** A wide picture that is fitted into its window was composed in a frame of this shape. */
export const COMPOSED_FOR = 1.6;
/** How it lies in the window: its size against the window's height, and how far its middle is moved right and down, in heights of the window. */
export interface Fit {
  scale: number;
  x: number;
  y: number;
}
export const AS_COMPOSED: Fit = { scale: 1, x: 0, y: 0 };
/** The same for the machines that stand beside the words of their acts; one that is not in it is as it was composed. */
export type Fits = ReadonlyMap<ActId, Fit>;
const NONE: Fits = new Map();

export const isTall = (aspect: number): boolean => aspect < PORTRAIT_ASPECT;

/** What was made for a frame of this shape. */
export function forShape<T>({ landscape, portrait, tablet = portrait }: ByShape<T>, aspect: number): T {
  if (!isTall(aspect)) return landscape;
  return aspect < TABLET_ASPECT ? portrait : tablet;
}

/** By how much more the lens takes in from top to bottom in a landscape frame that is narrower than the shot. */
const widening = (aspect: number): number => max(1, WIDE_ASPECT / aspect) ** WIDENING;

/** px to a height of a machine's picture as it was composed, in a wide window of this size. */
export const composedHeight = ({ width, height }: { width: number; height: number }): number => height / widening(width / height);

/** The lens for a frame of this shape, in degrees, from the one the shot was framed with. */
export function widen(fov: number, aspect: number): number {
  const half = tan(degToRad(fov) / 2);
  const toDegrees = PI / 180;
  if (isTall(aspect)) {
    if (aspect >= TALLEST_ASPECT) return fov;
    return min(WIDEST.portrait, (2 * atan((half * TALLEST_ASPECT) / aspect)) / toDegrees);
  }
  if (aspect >= WIDE_ASPECT) return fov;
  return min(WIDEST.landscape, (2 * atan(half * widening(aspect))) / toDegrees);
}

/** What the lens is set to. */
export interface LensSetting {
  focus: number;
  aperture: number;
}

/** Slow drift of a camera that is held by hand, and the way it leans after the pointer. */
export interface Sway {
  time: number;
  /** 0 to 1 */
  amount: number;
  pointer: { x: number; y: number };
}
const STILL: Sway = { time: 0, amount: 0, pointer: { x: 0, y: 0 } };

/** Where a key puts the camera and what it looks at, in the world. */
function placeKey(key: CameraKey, machine: OrbitPlace | null, eye: THREE.Vector3, look: THREE.Vector3): void {
  if (key.about === 'hole') {
    const [distance, height, bearing] = key.eye;
    aroundHole(eye, distance, degToRad(bearing), height);
    look.set(0, 0, 0);
    return;
  }
  if (!machine) throw new Error('a camera key in the frame of a machine, in an act without one');
  eye.set(...key.eye).applyMatrix4(machine.frame);
  look.set(...key.look).applyMatrix4(machine.frame);
}

/** Every act's keys as rows of distance, bearing, height, look x y z, fov, roll, focus and aperture. */
function pathKeys(aspect: number, fit: Fit, besides: Fits): Key<readonly number[]>[] {
  const frameAspect = isTall(aspect) ? aspect : max(aspect, WIDE_ASPECT);
  const keys: Key<readonly number[]>[] = [];
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  let last = 0;
  for (const act of TIMELINE) {
    const machine = act.scene.machine ? orbitPlace(act.scene.machine) : null;
    for (const key of forShape(act.scene.camera, aspect)) {
      placeKey(key, machine, eye, look);
      forward.subVectors(look, eye);
      const away = forward.length();
      const half = tan(degToRad(key.fov) / 2) * away;
      const [across, over] = key.offset ?? [0, 0];
      const isFitted = key.about === 'hole' && key.fits === true && !isTall(aspect);
      const beside = (key.about !== 'hole' && key.fits === true && besides.get(act.scene.id)) || AS_COMPOSED;
      // where the subject lies from the middle of the picture, to the right and up, as far off as it is
      const side = isFitted
        ? half * (across * COMPOSED_FOR + (2 * fit.x) / fit.scale)
        : half * (across * frameAspect + (2 * beside.x) / beside.scale);
      const rise = isFitted ? half * (over - (2 * fit.y) / fit.scale) : half * over;
      forward.divideScalar(away);
      right.crossVectors(forward, up.set(0, 1, 0)).normalize();
      up.crossVectors(right, forward);
      look.addScaledVector(right, -side).addScaledVector(up, -rise);
      // the way round to the next key is the short one
      const own = atan2(eye.x, eye.z);
      const bearing = keys.length ? own + TAU * round((last - own) / TAU) : own;
      last = bearing;
      const { roll = 0, focus = away, aperture = 0 } = key;
      // pose() widens what every key says, and this one is to be as wide as the fit has it
      const fov = isFitted
        ? radToDeg(2 * atan(half / away / fit.scale / widening(aspect)))
        : beside.scale === 1
          ? key.fov
          : radToDeg(2 * atan(half / away / beside.scale));
      keys.push([
        act.at(key.k),
        [hypot(eye.x, eye.z), bearing, eye.y, look.x, look.y, look.z, fov, roll, focus, aperture],
      ]);
    }
  }
  keys.forEach(([u], i) => {
    if (i > 0 && u <= keys[i - 1][0]) throw new Error(`camera keys out of order at u ${u}`);
  });
  return keys;
}

const hallRow = ({ eye, pitch, yaw, fov, roll, focus, aperture }: HallKey) => [
  ...eye,
  pitch,
  yaw,
  fov,
  roll,
  focus,
  aperture,
];

type Curve = (u: number) => number[];

export class CameraPath {
  /** what the camera of the last pose() looks at */
  readonly aim = new THREE.Vector3();
  private aspect = 1;
  private curve: Curve = trackAll(pathKeys(1, AS_COMPOSED, NONE));
  private hallCurve: Curve = this.hallKeys();

  /** Lays the path out for a frame of this shape, and what is fitted into it as fitFor() and fitsBeside() say for its size. */
  layout(aspect: number, fit = AS_COMPOSED, besides = NONE): void {
    this.aspect = aspect;
    this.curve = trackAll(pathKeys(aspect, fit, besides));
    this.hallCurve = this.hallKeys();
  }

  private hallKeys(): Curve {
    const act: TimedAct = timedAct('this-site');
    const keys = forShape(thisSite.hall.camera, this.aspect);
    return trackAll(keys.map((key) => [act.at(key.k), hallRow(key)]));
  }

  /** Where the camera is at u, about the hole and without its sway. */
  placeAt(u: number): { distance: number; bearing: number; height: number } {
    const [distance, bearing, height] = this.curve(u);
    return { distance, bearing, height };
  }

  /** The same in the world. */
  readonly positionAt = (u: number, out: THREE.Vector3): THREE.Vector3 => {
    const { distance, bearing, height } = this.placeAt(u);
    return aroundHole(out, distance, bearing, height);
  };

  pose(camera: THREE.PerspectiveCamera, u: number, { time, amount, pointer }: Sway = STILL): LensSetting {
    const [distance, bearing, height, x, y, z, fov, roll, focus, aperture] = this.curve(u);
    const { aim } = this;
    aroundHole(camera.position, distance, bearing, height);
    aim.set(x, y, z);
    camera.up.set(0, 1, 0);
    if (amount) {
      const reach = min(0.012 * camera.position.distanceTo(aim), 0.09) * amount;
      camera.position.x += reach * sin(time * 0.31) * 0.6;
      camera.position.y += reach * (sin(time * 0.43 + 1) * 0.6 - pointer.y * 1.2);
    }
    camera.lookAt(aim);
    camera.rotateY(-pointer.x * 0.012 * amount);
    camera.rotateZ(roll + 0.004 * sin(time * 0.23) * amount);
    this.setLens(camera, widen(fov, this.aspect), this.aspect);
    return { focus, aperture };
  }

  /** Where the camera on the far side is at u. The archive's frame runs back towards the viewer. */
  readonly hallPositionAt = (u: number, out: THREE.Vector3): THREE.Vector3 => {
    const [x, y, z] = this.hallCurve(u);
    const { height, distance } = thisSite.hall;
    return out.set(-x, height + y, -distance - z);
  };

  /** The camera on the far side. */
  poseHall(camera: THREE.PerspectiveCamera, u: number): LensSetting {
    const [, , , pitch, yaw, fov, roll, focus, aperture] = this.hallCurve(u);
    this.hallPositionAt(u, camera.position);
    camera.rotation.set(0, PI + degToRad(yaw), 0);
    camera.rotateX(degToRad(pitch));
    camera.rotateZ(roll);
    this.setLens(camera, widen(fov, this.aspect), this.aspect);
    return { focus, aperture };
  }

  private setLens(camera: THREE.PerspectiveCamera, fov: number, aspect: number): void {
    camera.fov = fov;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
