import * as THREE from 'three';
import type { ActScene } from '../acts/scene';
import { clamp01, ease, lerp, track, type Vec3 } from '../kit';
import { DISK_COLOR, darkness, type StageLight } from './lightRig';
import { orbitPlace, type OrbitPlace } from './orbit';
import { TIMELINE, timedAct, type TimedAct } from './timeline';

// Each act's lights, set up in the frame of its machine and cross-faded over
// the seam between two acts.

/** Half the width of that seam, in u. */
const SEAM = 0.09;
/** Where the rim light comes from in an act that says nothing about it, in the machine's frame. */
const RIM: Vec3 = [0.75, 0.35, -0.55];
const RIM_IN_HALL: Vec3 = [0.9, 0.35, -0.5];
/** An act without a machine whose light still casts the shadow of the one it borrows it from. */
const SHADOW_STAYS = 'banterpacks';

const VERTICAL = new THREE.Vector3(0, 1, 0);
/** Lights that fade from one act to the next. The one inside the machine and the shadow go out in between. */
const FADED = ['keyPower', 'rimPower', 'diskPower', 'skyPower'] as const;

/** The act whose machine this one is lit for: its own, or the one it says. */
const lightSource = (act: TimedAct): TimedAct | null => {
  if (act.scene.machine) return act;
  return act.scene.lit ? timedAct(act.scene.lit) : null;
};
const sources = TIMELINE.map(lightSource);
const keyShares = TIMELINE.map(({ scene }) => scene.light.keyShare && track(scene.light.keyShare));
export const litBy = ({ index }: TimedAct): TimedAct | null => sources[index];

const places = new Map(
  TIMELINE.flatMap(({ id, scene }) => (scene.machine ? [[id, orbitPlace(scene.machine)] as const] : [])),
);
export function placeOf({ id }: TimedAct): OrbitPlace {
  const place = places.get(id);
  if (!place) throw new Error(`the act "${id}" has no machine`);
  return place;
}

export interface LightingView {
  /** the camera's bearing, and what it looks at: an act without a machine is lit about these */
  bearing: number;
  aim: THREE.Vector3;
  /** how far the lights of an act's machine have come up, 0 to 1 */
  risen: (machine: TimedAct) => number;
}

export class ActLights {
  private readonly now = darkness();
  private readonly next = darkness();

  /** The light at u. The caller may change it until it asks again. */
  at(u: number, act: TimedAct, view: LightingView): StageLight {
    const now = this.setUp(u, act, this.now, view);
    const neighbour =
      u > act.to - SEAM ? TIMELINE[act.index + 1] : u < act.from + SEAM ? TIMELINE[act.index - 1] : null;
    if (!neighbour) return now;
    const next = this.setUp(u, neighbour, this.next, view);
    const away = neighbour.index > act.index ? act.to - u : u - act.from;
    const share = 0.5 * (1 - clamp01(away / SEAM));
    const eased = ease.sine(share);
    now.key.lerp(next.key, eased).normalize();
    now.rim.lerp(next.rim, eased).normalize();
    for (const power of FADED) now[power] = lerp(now[power], next[power], eased);
    now.disk.lerp(next.disk, eased);
    if (litBy(neighbour) !== litBy(act)) {
      now.shadow *= 1 - 2 * share;
      now.corePower *= 1 - 2 * share;
    }
    return now;
  }

  private setUp(u: number, act: TimedAct, out: StageLight, { bearing, aim, risen }: LightingView): StageLight {
    const source = litBy(act);
    const { light } = act.scene;
    const place = source && placeOf(source);
    const turn = place ? place.bearing : bearing;
    out.at.copy(place ? place.position : aim);
    out.key
      .set(...light.key)
      .applyAxisAngle(VERTICAL, turn)
      .normalize();
    out.rim
      .set(...(light.rim ?? RIM))
      .applyAxisAngle(VERTICAL, turn)
      .normalize();
    if (place) out.core.set(...light.core.at).applyMatrix4(place.frame);
    else out.core.set(0, 0, 0);
    const on = source ? risen(source) : 1;
    out.keyPower = light.keyPower * on * (keyShares[act.index]?.((u - act.from) / act.length) ?? 1);
    out.rimPower = light.rimPower * on;
    out.diskPower = light.diskPower * on;
    out.disk.set(light.disk ?? DISK_COLOR);
    out.corePower = light.core.power * on;
    out.skyPower = light.skyPower * on;
    out.shadow = act.scene.machine || act.scene.lit === SHADOW_STAYS ? 1 : 0;
    return out;
  }

  /** The far side is lit from the camera, wherever that turns. */
  inHall(camera: THREE.Camera, { light }: ActScene, disk: number, at: THREE.Vector3): StageLight {
    const { now } = this;
    now.at.copy(at);
    now.key
      .set(...light.key)
      .applyQuaternion(camera.quaternion)
      .normalize();
    now.rim
      .set(...RIM_IN_HALL)
      .applyQuaternion(camera.quaternion)
      .normalize();
    now.keyPower = light.keyPower;
    now.rimPower = light.rimPower;
    now.diskPower = disk;
    now.disk.set(DISK_COLOR);
    now.corePower = 0;
    now.skyPower = light.skyPower;
    now.shadow = 0;
    return now;
  }
}
