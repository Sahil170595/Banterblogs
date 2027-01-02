import * as THREE from 'three';
import type { SystemId } from '@/lib/ecosystem';
import { gateway } from '../acts';
import { TAU, clamp01, lerp } from '../kit';
import { forShape, type CameraPath } from './path';
import { Spotlight } from './spotlight';
import { lightAt, overAct } from './telling';
import { timedAct } from './timeline';

// The roll call: all nine machines on one tilted orbit. They stand still; it is
// the lens that moves. It draws back from the hole in the core of the galaxy,
// past them, until all are in the picture, and later flies on at the hole. What
// it flies at stays where it is in the picture, and everything else goes outwards
// from there and grows, so no machine ever comes before the hole.

const { cos, sin } = Math;
const { degToRad } = THREE.MathUtils;

const { lineUp } = gateway;
const act = timedAct('gateway');
const COMES = act.at(lineUp.gather[0]);
const [GOES, GONE] = lineUp.leave.map(act.at);

/** The nine, in the order they are named. */
export const LINE_UP = Object.keys(lineUp.stand.landscape) as SystemId[];

/** The lens gains speed as this power of the way it has to go, so that it leaves its place softly. */
const GAINS = 2;
/**
 * On the way back it is quickly past where there are few machines, and slow from there on: so they come into the picture
 * one after another. The way is this share of a slow one, and the rest of a quick one. Both die away like a glide, so
 * many times over the act: nobody can say where it stops.
 */
const BACK = { slow: 9.4, quick: 14, share: 0.55 };
const LIT = { ...lineUp.lit, from: degToRad(lineUp.lit.from) };
/** Straight before the hole there is no side to light a machine from. None stands there. */
const LEAST_ASIDE = 1e-6;
/** What each machine is doing at u. */
const poses = new Map(LINE_UP.map((id) => [id, overAct(lineUp.pose[id] ?? 1)]));
/** The key whose bearing the orbit faces: the one the names are read at. */
const READ_AT = 2;

interface Place {
  /** radians round the orbit from the point nearest the camera */
  at: number;
  distance: number;
  height: number;
}

/** How one machine stands at one moment. */
export interface Standing {
  position: THREE.Vector3;
  /** radians about the vertical */
  heading: number;
  scale: number;
  /** the share of the light that falls on it: less while others are told of, more while its name is pointed at */
  stage: number;
  /** where the light of the hole falls on it from, and how dark its other side is */
  hole: THREE.Vector4;
  /** how far the dust has it, 0 to 1 */
  dust: number;
  action: number;
}

/** How far the lens is from its place before the line-up at u, 0 to 1: before it comes to rest there (k), and after it leaves. */
const awayAt = (u: number, rests: number): number => {
  const back = clamp01((act.at(rests) - u) / (act.at(rests) - COMES));
  if (back > 0) return lerp(back ** (BACK.quick * rests), back ** (BACK.slow * rests), BACK.share);
  return clamp01((u - GOES) / (GONE - GOES)) ** GAINS;
};

export class LineUpOrbit {
  readonly spotlight = new Spotlight();
  private bearing = 0;
  private tilt = 0;
  private scale = 1;
  /** how far the lens flies past the machines */
  private passes = 0;
  private rests = 1;
  private drifts = { by: 0, every: 1 };
  private places = new Map<SystemId, Place>();
  /** the lens as it flew last, and the way from it to the hole */
  private readonly eye = new THREE.Vector3();
  private readonly toCore = new THREE.Vector3(0, 0, -1);
  private readonly sight = new THREE.Vector3();
  private readonly hole = new THREE.Vector4();

  /** Turns the orbit towards the camera, for a frame of this shape. */
  layout(aspect: number, path: CameraPath): void {
    const stands = forShape(lineUp.stand, aspect);
    const camera = new THREE.PerspectiveCamera();
    path.pose(camera, act.at(gateway.camera.landscape[READ_AT].k));
    this.bearing = Math.atan2(camera.position.x, camera.position.z);
    this.tilt = degToRad(forShape(lineUp.tilt, aspect));
    this.scale = forShape(lineUp.scale, aspect);
    this.passes = forShape(lineUp.passes, aspect);
    this.rests = forShape(lineUp.rests, aspect);
    this.drifts = forShape(lineUp.drifts, aspect);
    this.places = new Map(
      LINE_UP.map((id) => {
        const { at, distance, height } = stands[id];
        return [id, { at: degToRad(at), distance, height }];
      }),
    );
  }

  /** Takes a camera that is posed for u on towards the core of the galaxy, past the machines. time: in seconds */
  fly(camera: THREE.Camera, toCore: THREE.Vector3, u: number, time = 0): void {
    if (u <= COMES || u >= GONE) return;
    const away = awayAt(u, this.rests);
    const drift = this.drifts.by * sin((TAU * time) / this.drifts.every) * (1 - away);
    camera.position.addScaledVector(toCore, this.passes * away + drift);
    camera.updateMatrixWorld();
    this.eye.copy(camera.position);
    this.toCore.copy(toCore);
  }

  /** Where the light of the hole falls from on what stands here: from beside it, and a little from behind if it is near. */
  private litFrom(position: THREE.Vector3, near: number): THREE.Vector4 {
    const { eye, toCore, sight, hole } = this;
    sight.subVectors(position, eye).normalize();
    const ahead = sight.dot(toCore);
    const side = Math.sqrt(Math.max(1 - ahead * ahead, LEAST_ASIDE));
    const from = LIT.from * Math.max(near, 0);
    const [across, behind] = [(LIT.off * cos(from)) / side, LIT.off * sin(from)];
    // across the line of sight, towards the hole
    return hole.set(
      position.x + across * (toCore.x - ahead * sight.x) + behind * sight.x,
      position.y + across * (toCore.y - ahead * sight.y) + behind * sight.y,
      position.z + across * (toCore.z - ahead * sight.z) + behind * sight.z,
      LIT.shade,
    );
  }

  /** A place on the orbit: the angle from the point nearest the camera, the distance, and the height off its plane. */
  private onOrbit({ at, distance, height }: Place, out: THREE.Vector3): THREE.Vector3 {
    const { bearing, tilt } = this;
    const near = distance * cos(at);
    const side = distance * sin(at);
    return out.set(
      side * cos(bearing) + near * cos(tilt) * sin(bearing),
      height - near * sin(tilt),
      near * cos(tilt) * cos(bearing) - side * sin(bearing),
    );
  }

  /** Where this machine stands at u, or nothing while the lens is past all of them. */
  standingAt(id: SystemId, u: number, position: THREE.Vector3): Standing | null {
    const place = this.places.get(id);
    if (!place || u <= COMES || u >= GONE) return null;
    this.onOrbit(place, position);
    const behind = clamp01(-cos(place.at));
    return {
      position,
      heading: this.bearing + (lineUp.face[id] ?? lineUp.turn),
      scale: this.scale * (lineUp.size[id] ?? 1),
      stage: lightAt(id, u) * this.spotlight.liftOf(id) * lerp(1, lineUp.behind, behind),
      hole: this.litFrom(position, cos(place.at)),
      dust: lineUp.dust * behind,
      action: poses.get(id)?.(u) ?? 1,
    };
  }
}
