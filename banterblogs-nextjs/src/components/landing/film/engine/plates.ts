import * as THREE from 'three';
import { thisSite } from '../acts';
import { TAU, clamp01, span } from '../kit';
import type { PlateBodies, PlateStir } from '../machines/archive';
import type { FilmPlate, FilmPoint } from '../types';
import { Flight } from './flight';
import { timedAct } from './timeline';

// The archive under the pointer. Which plate is there is worked out from the
// camera and the plates of the picture just drawn, so it is the one that is
// seen, and nothing is asked of the GPU. That plate rises and lights up, those
// beside it answer, and all of them settle when it is let go.

const { abs, cos, exp, hypot, max, sin, sqrt } = Math;

const act = timedAct('this-site');
const [OPENS, OPEN] = thisSite.hall.live.map(act.at);
const [INVITES, INVITED] = thisSite.hall.invites.map(act.at);
/** The floor has to be this far open before a plate is picked, or the first one would hardly rise. */
const PICKED_FROM = 0.5;

/** How a plate moves: seconds of one swing, and the share of it that is damped away, which is all of it at 1. */
const RISES = { period: 0.62, damping: 0.74 };
const SETTLES = { period: 0.78, damping: 0.92 };
/** The plates beside the one that is picked: how far they rise with it, over how many more that wears off, how late. */
const ANSWER = { share: 0.17, reach: 1.4, slower: 1.35 };
/** Its light comes up at once and goes out slowly, so a pointer that crosses the floor leaves a trail: per second. */
const LIGHTS_UP = 16;
const GOES_OUT = 3.6;
/** While one is picked, the lettering of the others steps back this far, and the invitation is lit this much. */
const HUSHED = 0.3;
const YIELDS = 0.25;
/** The invitation: how brightly it is lit and how far it has risen, by how much its light breathes, in how many seconds. */
const INVITATION = { light: 0.62, rise: 0.3, breath: 0.16, seconds: 5.2 };
/** closer than this to where it belongs, and slower, a plate stands */
const STANDS = 1e-3;

export interface Swinging {
  value: number;
  speed: number;
}

/** A damped spring, `dt` seconds later. Exact, so it moves alike at any frame rate. */
export function swing(
  { value, speed }: Swinging,
  goal: number,
  { period, damping }: { period: number; damping: number },
  dt: number,
): Swinging {
  const natural = TAU / period;
  const decay = natural * damping;
  const turning = natural * sqrt(1 - damping * damping);
  const away = value - goal;
  const drive = (speed + decay * away) / turning;
  const [fade, c, s] = [exp(-decay * dt), cos(turning * dt), sin(turning * dt)];
  return {
    value: goal + fade * (away * c + drive * s),
    speed: fade * (speed * c - (decay * drive + turning * away) * s),
  };
}

/* ---- picking */

const toLocal = new THREE.Matrix4();
const local = new THREE.Ray();
const box = new THREE.Box3();
const hit = new THREE.Vector3();

const placed = new THREE.Matrix4();

/**
 * The plate a ray from the lens meets first. What stands on a plate belongs to it, and so does the air it has risen
 * through: otherwise a pointer at its near edge would let it go as soon as it rose. A ray that falls between two plates
 * goes to the nearer one.
 */
export function pickPlate(ray: THREE.Ray, bodies: PlateBodies, toWorld: THREE.Matrix4): number | null {
  for (const isGapClosed of [false, true]) {
    let nearest = Infinity;
    let picked: number | null = null;
    /** against the ray in the plate's own frame, where distances are the same: nothing here is scaled */
    const offer = (index: number, solid: THREE.Box3) => {
      const distance = local.intersectBox(solid, hit) ? hit.distanceTo(local.origin) : Infinity;
      if (distance >= nearest) return;
      nearest = distance;
      picked = index;
    };
    for (let i = 0; i < bodies.count; i++) {
      placed.multiplyMatrices(toWorld, bodies.matrixAt(i, placed));
      local.copy(ray).applyMatrix4(toLocal.copy(placed).invert());
      for (const solid of bodies.solids) {
        box.copy(solid);
        box.min.y -= max(0, bodies.heightOf(i));
        if (isGapClosed) box.expandByVector(hit.set(bodies.gap[0], 0, bodies.gap[1]));
        offer(i, box);
      }
      if (i === bodies.person.plate) offer(i, bodies.person.body);
    }
    if (picked !== null) return picked;
  }
  return null;
}

/** The ray from a camera through a point of its picture, 0 to 1 from the left and from the top. */
export function rayThrough(camera: THREE.PerspectiveCamera, { x, y }: FilmPoint, out: THREE.Ray): THREE.Ray {
  out.origin.setFromMatrixPosition(camera.matrixWorld);
  out.direction
    .set(x * 2 - 1, 1 - y * 2, 0.5)
    .unproject(camera)
    .sub(out.origin)
    .normalize();
  return out;
}

const corner = new THREE.Vector3();

/** Where a plate is in the picture. */
function outlineOf(index: number, bodies: PlateBodies, toWorld: THREE.Matrix4, camera: THREE.Camera): FilmPlate {
  placed.multiplyMatrices(toWorld, bodies.matrixAt(index, placed));
  const at = (which: number): FilmPoint => {
    const { x, y } = corner.copy(bodies.corners[which]).applyMatrix4(placed).project(camera);
    return { x: (x + 1) / 2, y: (1 - y) / 2 };
  };
  return { index, corners: [at(0), at(1), at(2), at(3)] };
}

/* ---- lifting */

/** How far a plate rises with the one that is picked: all the way if it is that one. */
export function answerOf(places: PlateBodies['places'], index: number, picked: number | null): number {
  if (picked === null) return 0;
  if (index === picked) return 1;
  const [own, other] = [places[index], places[picked]];
  const away = hypot(own.across - other.across, own.along - other.along);
  return ANSWER.share * clamp01(1 - (away - 1) / ANSWER.reach) ** 2;
}

export class Plates implements PlateStir {
  rise = new Float32Array(0);
  light = new Float32Array(0);
  isAny = false;
  /** Whether the reader can pick one at all. If not, none answers and none is lit: that would promise it. */
  isOffered = true;
  /** where the pointer is in the picture, as long as it means the picture */
  point: FilmPoint | null = null;
  picked: number | null = null;
  readonly flight = new Flight();

  private bodies: PlateBodies | null = null;
  private toWorld = new THREE.Matrix4();
  private springs: Swinging[] = [];
  private lit = new Float32Array(0);
  /** how much one plate has the attention, 0 to 1 */
  private attention = 0;
  /** how far the floor answers the pointer at the moment drawn */
  private open = 0;
  private stands = true;
  /** the point that was last looked at */
  private looked: Plates['point'] = null;
  private last: FilmPlate | null = null;
  private readonly ray = new THREE.Ray();

  /** The archive is in. toWorld: where its frame stands, kept up to date by whoever owns it. */
  take(bodies: PlateBodies, toWorld: THREE.Matrix4): void {
    this.bodies = bodies;
    this.toWorld = toWorld;
    this.rise = new Float32Array(bodies.count);
    this.light = new Float32Array(bodies.count);
    this.lit = new Float32Array(bodies.count);
    this.springs = Array.from({ length: bodies.count }, () => ({ value: 0, speed: 0 }));
  }

  /** The next picture will differ from the last, or has to be looked at again. */
  get isRestless(): boolean {
    return this.open > 0 && (!this.stands || this.flight.isUnderway || this.point !== this.looked);
  }

  /** Moves everything on by `dt` seconds. */
  step(dt: number): void {
    const { bodies, picked, springs, lit } = this;
    this.flight.step(dt);
    if (!bodies || this.stands) return;
    let moves = false;
    for (let i = 0; i < bodies.count; i++) {
      const goal = answerOf(bodies.places, i, picked);
      const { period, damping } = goal > springs[i].value ? RISES : SETTLES;
      const isIt = i === picked;
      const next = swing(springs[i], goal, { period: isIt ? period : period * ANSWER.slower, damping }, dt);
      const brightness = isIt ? 1 : 0;
      const glow = brightness + (lit[i] - brightness) * exp(-(isIt ? LIGHTS_UP : GOES_OUT) * dt);
      const hasArrived = abs(next.value - goal) < STANDS && abs(next.speed) < STANDS && abs(glow - brightness) < STANDS;
      springs[i] = hasArrived ? { value: goal, speed: 0 } : next;
      lit[i] = hasArrived ? brightness : glow;
      moves ||= !hasArrived;
    }
    const wanted = picked === null ? 0 : 1;
    this.attention = wanted + (this.attention - wanted) * exp(-GOES_OUT * dt);
    if (abs(this.attention - wanted) < STANDS) this.attention = wanted;
    this.stands = !moves && this.attention === wanted;
  }

  /** What the plates look like at this moment of the film. */
  pose(u: number, time: number): void {
    const { bodies, springs, lit, rise, light } = this;
    if (!bodies) return;
    this.open = this.isOffered ? span(u, OPENS, OPEN) : 0;
    const invites = this.isOffered ? span(u, INVITES, INVITED) : 0;
    this.isAny = this.open > 0 || invites > 0;
    if (!this.isAny) return;
    const breath = 1 - INVITATION.breath * (0.5 - 0.5 * cos((TAU * time) / INVITATION.seconds));
    const hushed = HUSHED * this.attention * this.open;
    const flares = 1 + this.flight.share;
    for (let i = 0; i < bodies.count; i++) {
      const own = lit[i] * this.open;
      rise[i] = springs[i].value * this.open;
      light[i] = own * (i === this.picked ? flares : 1) - hushed * (1 - clamp01(own));
    }
    // it goes with whoever walks there, from plate to plate
    for (const plate of bodies.person.path) {
      const share = bodies.person.shareOn(plate, time) * invites;
      if (!share) continue;
      const held = 1 - (1 - YIELDS) * this.attention * this.open * (plate === this.picked ? 0 : 1);
      light[plate] = max(light[plate], INVITATION.light * breath * share * held);
      rise[plate] = max(rise[plate], INVITATION.rise * share);
    }
  }

  /**
   * Looks at the picture just drawn, through the camera that drew it. Null: no plate is under the pointer. Undefined:
   * the plates do not answer here.
   */
  look(camera: THREE.PerspectiveCamera): FilmPlate | null | undefined {
    const { bodies, point, flight } = this;
    this.looked = point;
    if (!bodies || this.open < PICKED_FROM) {
      this.pick(null);
      return undefined;
    }
    // on its way, the camera sees the plate from too near to say where it is
    if (flight.plate !== null) return this.last;
    this.pick(point && pickPlate(rayThrough(camera, point, this.ray), bodies, this.toWorld));
    this.last = this.picked === null ? null : outlineOf(this.picked, bodies, this.toWorld, camera);
    return this.last;
  }

  private pick(next: number | null): void {
    if (next === this.picked) return;
    this.picked = next;
    this.stands = false;
  }

  /** Flies at a plate, or comes back. */
  flyAt(plate: number | null): void {
    if (plate !== null && (!this.bodies || plate < 0 || plate >= this.bodies.count)) return;
    if (plate !== null) this.pick(plate);
    this.flight.to(plate);
  }

  /** Moves the camera along its way to the plate it flies at, or leaves it alone. Returns what the lens does then. */
  bend(camera: THREE.PerspectiveCamera): ReturnType<Flight['bend']> | null {
    const { bodies, flight } = this;
    if (!bodies || !flight.isUnderway) return null;
    return flight.bend(camera, placed.multiplyMatrices(this.toWorld, bodies.matrixAt(flight.target, placed)));
  }
}
