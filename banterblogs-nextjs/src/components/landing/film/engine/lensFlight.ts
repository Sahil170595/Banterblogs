import * as THREE from 'three';
import { screensAt } from '../../pace';
import { span, track, trackAll, type Key } from '../kit';
import type { Placed } from './galaxy/galaxy';
import { RADII, farFor, shadowFrom } from './galaxy/sagittarius';
import { WIDEST } from './galaxy/shaders/lensing';
import {
  DAWNS,
  FALLS,
  HALL,
  HEEDS,
  HOLDS_THE_WORDS,
  INWARD,
  LETS_GO,
  LETS_GO_AGAIN,
  LINES,
  OUTSIDE,
  SHUTTER,
  STANDS_BEHIND_THEM,
  TAKES_UP,
  THINNED,
  THROUGH,
  VIEWS,
  WINDOW,
  WITHIN,
  WORDS_REACH,
  type Place,
} from './lensKeys';
import { CameraPath, COMPOSED_FOR, forShape, isTall } from './path';

// Where the lens is in the galaxy, and how it looks into it. The machines stand in
// the film's own world, and the lens has a second place, in the galaxy: it drifts
// while they are shown, and flies thousands of light years where they are not.
// While machines are seen the galaxy stands still in their world. In the dives
// nothing else is there, and the lens turns as its keys say (lensKeys.ts).

const { asinh, atan, hypot, min, sinh, tan } = Math;
const { clamp, degToRad, smoothstep } = THREE.MathUtils;

/** The core of the galaxy, eight units from where the film begins (galaxy/shaders/space.ts). */
export const CORE = new THREE.Vector3(8, 0, 0);

/** places at which the way of a fall is worked out: it has to follow a camera that changes for another within one */
const FALL_STEPS = 140;
/** 1 at the first of two distances, 0 at the second, and between them as distances grow: by shares */
const gone = (away: number, [from, to]: readonly [number, number]) => smoothstep(Math.log(away), Math.log(to), Math.log(from));

/** It starts and stops over a fifth of the way each, and turns evenly between, so that nothing is ever whipped past. */
const RAMP = 0.2;
const even = (t: number): number => {
  const rest = Math.min(t, 1 - t);
  const gone = rest < RAMP ? (rest * rest) / (2 * RAMP) : rest - RAMP / 2;
  const share = gone / (1 - RAMP);
  return t < 0.5 ? share : 1 - share;
};
/** The way the tunnel runs, in the world of the archive. */
const ALONG = new THREE.Vector3(0, 0, 1);

/** nearer to the core than this, the lens goes on at an even pace */
const CLOSE = 1e-4;
/** so far from the core, as a share of the width, a second point of the band's middle is taken */
const REACH = 0.2;

const eyeOf = ([away, left, over]: readonly number[], out: THREE.Vector3): THREE.Vector3 =>
  out.set(CORE.x - away, left * away, over * away);

/** Where the sky stands that is seen this way through the open window (galaxy/shaders/lensing.ts). */
function throughWindow(way: THREE.Vector3): THREE.Vector3 {
  const seen = way.angleTo(ALONG);
  const axis = new THREE.Vector3().crossVectors(ALONG, way).normalize();
  return way.copy(ALONG).applyAxisAngle(axis, 2 * atan(tan(seen / 2) / WIDEST));
}

/** The turn of the galaxy that puts its core and its plane so in the picture of this camera. bent: what the light goes through on its way. */
function turnFor(
  [x, y, falls]: readonly number[],
  eye: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  bent: (way: THREE.Vector3) => THREE.Vector3 = (way) => way,
): THREE.Quaternion {
  const ray = (across: number, down: number) =>
    bent(new THREE.Vector3(across * 2 - 1, 1 - down * 2, 0.5).unproject(camera).sub(camera.position).normalize());
  // in the picture: the way to the core, and at a right angle to it the way out of the plane
  const towards = ray(x, y);
  const slope = degToRad(falls);
  const along = ray(x + REACH * Math.cos(slope), y + REACH * Math.sin(slope) * camera.aspect);
  const pole = along.cross(towards).normalize();
  const seen = new THREE.Matrix4().makeBasis(towards, new THREE.Vector3().crossVectors(pole, towards), pole);
  // the same three in the galaxy, seen from where the lens is
  const core = new THREE.Vector3().subVectors(CORE, eye).normalize();
  const out = new THREE.Vector3(0, 0, 1).addScaledVector(core, -core.z).normalize();
  const there = new THREE.Matrix4().makeBasis(core, new THREE.Vector3().crossVectors(out, core), out);
  return new THREE.Quaternion().setFromRotationMatrix(seen.multiply(there.transpose()));
}

export class LensFlight {
  /** how much of the shutter there is, 0 to 1 */
  readonly shutter = track([...SHUTTER]);
  private place: (u: number) => number[] = () => [CORE.x, 0, 0];
  private look: (u: number) => number[] = () => [0.5, 0.5, 0];
  private readonly opening = new THREE.Quaternion();
  private readonly lineUp = new THREE.Quaternion();
  private readonly hall = new THREE.Quaternion();
  /** how the galaxy stands for the camera of the far side while that flies in the core */
  private readonly inCore = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly held = new THREE.Quaternion();
  private readonly earlier = new THREE.PerspectiveCamera();
  /** the camera of this moment in a steady hand */
  private readonly steady = new THREE.PerspectiveCamera();
  private path: CameraPath | null = null;
  private readonly matrix = new THREE.Matrix4();
  private readonly from = new THREE.Vector3();
  private readonly placed: Placed = {
    eye: new THREE.Vector3(),
    frame: new THREE.Matrix3(),
    from: null,
    isWithin: false,
    sky: 1,
    heart: 0,
    body: 0,
    window: { way: ALONG.clone(), half: Math.PI },
    words: 0,
    twinkles: 0,
  };
  private readonly windowAt = track(WINDOW.map(([u, half]) => [u, Math.log(half)]));

  /** Lays it out for a frame of this shape and of so many pixels of the page in height. cut: from there on the camera of the far side draws the picture. */
  layout(aspect: number, path: CameraPath, cut: number, height = LINES): void {
    this.path = path;
    const camera = new THREE.PerspectiveCamera(30, aspect, 0.05, 400);
    // what counts to the eye is the share by which it comes nearer, but for the last bit, where it flies through
    const placesOf = (places: readonly Key<Place>[]) => {
      const away = track(places.map(([u, place]) => [u, asinh(place[0] / CLOSE)]));
      const aside = trackAll(places.map(([u, [, left, over]]) => [u, [left, over]]));
      return (u: number) => [CLOSE * sinh(away(u)), ...aside(u)];
    };
    const [inward, outside] = [placesOf(INWARD), placesOf(OUTSIDE)];
    const { disc, opening, lineUp, dives } = forShape(VIEWS, aspect);
    const [from, stands, goes, to] = HOLDS_THE_WORDS;
    path.pose(camera, stands);
    const half = atan(disc * min(aspect, 1) * tan(degToRad(camera.fov) / 2));
    this.placed.words = WORDS_REACH / ((disc * min(aspect, 1) * height) / 2);
    const forWords = farFor(half) / RADII / inward(stands)[0];
    const forMachines = lineUp.away / inward(lineUp.seen)[0];
    const [leaves, there, goesOn, near] = STANDS_BEHIND_THEM;
    const byWay = (u: number) => {
      const [away, ...aside] = inward(u);
      const words = forWords ** (span(u, from, stands) * (1 - span(u, goes, to)));
      return [away * words * forMachines ** (span(u, leaves, there) * (1 - span(u, goesOn, near))), ...aside];
    };
    const falls = FALLS.map(([begins, ends, grows]) => ({ begins, ends, away: this.fallOf([begins, ends], grows, byWay, path, cut) }));
    this.place = (u) => {
      if (u >= THROUGH) return outside(u);
      const [away, ...aside] = byWay(u);
      return [falls.find(({ begins, ends }) => u > begins && u < ends)?.away(u) ?? away, ...aside];
    };
    this.look = trackAll([...dives]);
    // however the line-up is fitted into its window, the hole keeps its place among the machines
    const composed = new CameraPath();
    composed.layout(isTall(aspect) ? aspect : COMPOSED_FOR);
    // the still of a landscape window narrower than that was taken in a wide one, and the film takes over from it with the same sky
    const opens = aspect < COMPOSED_FOR ? composed : path;
    for (const [turn, taken, { seen, look }] of [[this.opening, opens, opening], [this.lineUp, composed, lineUp]] as const) {
      taken.pose(camera, seen);
      turn.copy(turnFor(look, this.eyeAt(seen), camera));
    }
    const hall = forShape(HALL, aspect);
    path.poseHall(camera, hall.seen);
    this.hall.copy(turnFor(hall.look, this.eyeAt(hall.seen), camera, throughWindow));
    path.poseHall(camera, cut);
    this.inCore.copy(turnFor(this.look(cut), this.eyeAt(cut), camera));
  }

  /** How far off the core is while the lens falls, in units (FALLS). byWay: where it is by its keys. */
  private fallOf(
    [from, to]: readonly [number, number],
    grows: (gone: number) => number,
    byWay: (u: number) => number[],
    path: CameraPath,
    cut: number,
  ): (u: number) => number {
    const camera = new THREE.PerspectiveCamera();
    const halfHeight = (u: number) => {
      if (u < cut) path.pose(camera, u);
      else path.poseHall(camera, u);
      return tan(degToRad(camera.fov) / 2);
    };
    const radii = ([, left, over]: readonly number[]) => RADII * hypot(1, left, over);
    const [first, last] = [from, to].map((u) => {
      const place = byWay(u);
      return Math.log(tan(shadowFrom(place[0] * radii(place))) / halfHeight(u));
    });
    return track(
      Array.from({ length: FALL_STEPS + 1 }, (_, i) => {
        const u = from + ((to - from) * i) / FALL_STEPS;
        const size = Math.exp(first + (last - first) * grows((screensAt(u) - screensAt(from)) / (screensAt(to) - screensAt(from))));
        return [u, farFor(atan(size * halfHeight(u))) / radii(byWay(u))] as const;
      }),
    );
  }

  private eyeAt(u: number, out = new THREE.Vector3()): THREE.Vector3 {
    return eyeOf(this.place(u), out);
  }

  /** Puts the lens in its place; how the galaxy is turned comes after. */
  private go(u: number): Placed {
    const { placed, from } = this;
    const [away] = this.place(u);
    const isThrough = u >= THROUGH;
    this.eyeAt(u, placed.eye);
    placed.from = isThrough ? null : from.subVectors(placed.eye, CORE).multiplyScalar(RADII);
    placed.isWithin = !isThrough && away < WITHIN.at;
    placed.sky = isThrough ? span(u, ...DAWNS) : placed.isWithin ? 1 - gone(away, WITHIN.comes) : gone(away, WITHIN.goes);
    placed.heart = isThrough ? 0 : gone(away, WITHIN.heart);
    placed.body = isThrough ? 0 : gone(away, WITHIN.body) * (1 - (1 - THINNED.to) * span(u, ...THINNED.goes));
    placed.window.half = isThrough ? Math.exp(this.windowAt(u)) : Math.PI;
    placed.twinkles = 0;
    return placed;
  }

  /** For the camera among the machines, posed for u. */
  at(u: number, camera: THREE.PerspectiveCamera): Placed {
    const { turn, opening, lineUp } = this;
    const placed = this.go(u);
    if (u <= LETS_GO[0]) return this.write(opening);
    if (u >= TAKES_UP[1] && u <= LETS_GO_AGAIN[0]) return this.write(lineUp);
    turn.copy(turnFor(this.look(u), placed.eye, camera));
    if (u < LETS_GO[1]) turn.slerp(this.stillSeen(u), 1 - span(u, ...LETS_GO, even));
    else if (u > TAKES_UP[0]) turn.slerp(lineUp, u < TAKES_UP[1] ? span(u, ...TAKES_UP) : 1 - span(u, ...LETS_GO_AGAIN));
    return this.write(turn);
  }

  /**
   * The opening's stand, turned with the camera since that last heeded it. With its path alone, and not with its sway:
   * that is seen in the sky as it is in the machines, up to here and from here on.
   */
  private stillSeen(u: number): THREE.Quaternion {
    const { earlier, steady, held, path } = this;
    const [from, to] = HEEDS;
    const over = clamp((u - from) / (to - from), 0, 1);
    // slows down evenly, and has gone half as far when it stops
    if (path) {
      const aim = path.aim.clone();
      path.pose(steady, u);
      path.pose(earlier, u < from ? u : from + (to - from) * (over - (over * over) / 2));
      path.aim.copy(aim);
    }
    return held.copy(steady.quaternion).multiply(earlier.quaternion.invert()).multiply(this.opening);
  }

  /** The way to the core in the world of the machines. */
  coreFor(u: number, camera: THREE.PerspectiveCamera): THREE.Vector3 {
    const { eye, frame } = this.at(u, camera);
    return new THREE.Vector3().subVectors(CORE, eye).normalize().applyMatrix3(frame);
  }

  /** Half the angle that the black disc of the hole is seen under, in radians: none on its other side. */
  shadowAt(u: number): number {
    const { from } = this.go(u);
    return from ? shadowFrom(from.length()) : 0;
  }

  /** For the camera of the far side: into the hole, with the archive before it, and out under a sky that opens. */
  inHall(u: number, camera: THREE.Camera, archive: THREE.Vector3): Placed {
    const { turn, inCore, hall } = this;
    const placed = this.go(u);
    if (u >= THROUGH) {
      placed.window.way.copy(ALONG).applyQuaternion(turn.copy(hall).invert());
      return this.write(hall);
    }
    const seen = new THREE.Vector3().subVectors(CORE, placed.eye).normalize().applyQuaternion(inCore);
    const there = new THREE.Vector3().subVectors(archive, camera.position).normalize();
    return this.write(turn.setFromUnitVectors(seen, there).multiply(inCore));
  }

  private write(turn: THREE.Quaternion): Placed {
    this.placed.frame.setFromMatrix4(this.matrix.makeRotationFromQuaternion(turn));
    return this.placed;
  }
}
