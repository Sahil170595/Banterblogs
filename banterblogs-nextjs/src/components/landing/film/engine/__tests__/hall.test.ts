import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { thisSite } from '../../acts';
import { ease, packAssemblies, setDetail, span, unpackParts } from '../../kit';
import { isInstanced } from '../../kit/flags';
import { PLATES_AROUND } from '../../layouts';
import { screensAt, uAtScreens } from '../../../pace';
import { MACHINES } from '../../machines';
import { RADIUS, rig as archiveRig } from '../../machines/archive';
import { standInMaterials } from '../../materials/standIns';
import { HALL_PLACE, isTunnelThere, runAt, wakeSky } from '../hall';
import { LensFlight } from '../lensFlight';
import { CameraPath } from '../path';
import { FILM_END, timedAct } from '../timeline';

// The flight down the tunnel, as somebody sees it who watches single plates: what
// is in the picture at each step, and how large it is there.

const { at } = timedAct('this-site');
const { hall } = thisSite;
const SHAPES = {
  laptop: 1440 / 900,
  'wide screen': 2560 / 1080,
  'square window': 1,
  'narrow window': 0.82,
  tablet: 820 / 1180,
  phone: 390 / 844,
  'tall phone': 360 / 800,
};
/** screens of scroll in one frame while somebody watches */
const FRAME = 0.0074;
/** a smaller share of the picture than this is not seen */
const UNSEEN = 1e-5;
/** the most that a plate of the archive may be smaller than it was, as a share: it turns while it comes nearer */
const TURNS = 0.02;
const TIME = 12;
/** half the angle of the black disc once that is all there is, in radians */
const ALL_BLACK = Math.PI / 2;

setDetail(0.5);
const counts = { reports: REPORTS.COUNT, measurements: MEASUREMENTS.COUNT };
const packed = packAssemblies(MACHINES.archive.build({ detail: 0.5, counts }));

/** The share of the picture that a flat thing takes, in clip space: what is outside is cut off. */
function shareOf(outline: readonly THREE.Vector4[]): number {
  const sides: ((v: THREE.Vector4) => number)[] = [
    (v) => v.w - 0.05,
    (v) => v.w - v.x,
    (v) => v.w + v.x,
    (v) => v.w - v.y,
    (v) => v.w + v.y,
  ];
  const inside = sides.reduce<readonly THREE.Vector4[]>(
    (corners, side) =>
      corners.flatMap((a, i) => {
        const b = corners[(i + 1) % corners.length];
        const [from, to] = [side(a), side(b)];
        const kept = from >= 0 ? [a] : [];
        return from * to < 0 ? [...kept, a.clone().lerp(b, from / (from - to))] : kept;
      }),
    outline,
  );
  const twice = inside.reduce((sum, a, i) => {
    const b = inside[(i + 1) % inside.length];
    return sum + (a.x * b.y - b.x * a.y) / (a.w * b.w);
  }, 0);
  return Math.abs(twice) / 8;
}

function fly(aspect: number) {
  const rig = archiveRig(unpackParts(packed), standInMaterials(), { counts, letters: null });
  const group = new THREE.Group();
  group.position.copy(HALL_PLACE);
  group.rotation.y = Math.PI;
  group.add(rig.root);
  const slab = rig.root.getObjectByName('slab');
  if (!slab || !isInstanced(slab)) throw new Error('the archive has no plates');
  const path = new CameraPath();
  path.layout(aspect);
  const camera = new THREE.PerspectiveCamera(60, aspect, 0.05, 400);
  const [unrolls, drifts] = [hall.unroll.map(at), hall.drift.map(at)];
  const plate = new THREE.Matrix4();
  return (u: number, shadow = ALL_BLACK) => {
    path.poseHall(camera, u);
    rig.update(span(u, unrolls[0], unrolls[1], ease.linear), TIME, 1 - span(u, drifts[0], drifts[1]), undefined, runAt(u, path, shadow));
    group.updateMatrixWorld(true);
    const zoom = 1 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const plates = Array.from({ length: slab.count }, (_, i) => {
      slab.getMatrixAt(i, plate);
      plate.premultiply(group.matrixWorld);
      const corners = rig.plates.corners.map((corner) => corner.clone().applyMatrix4(plate));
      return {
        share: shareOf(corners.map(({ x, y, z }) => new THREE.Vector4(x, y, z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix))),
        size: zoom / camera.position.distanceTo(new THREE.Vector3().setFromMatrixPosition(plate)),
      };
    });
    return { plates, own: rig.plates.count, z: camera.position.z };
  };
}

describe.each(Object.entries(SHAPES))('the flight down the tunnel on a %s', (_, aspect) => {
  const see = fly(aspect);
  const steps: number[] = [];
  for (let u = at(hall.tunnel.from); u < FILM_END; u += FRAME) steps.push(u);
  const flight = steps.map((u) => ({ u, ...see(u) }));
  const { own } = flight[0];
  const isSeen = (i: number, step: number) => (flight[step].plates[i]?.share ?? 0) > UNSEEN;

  it('never stops and never goes back', () => {
    for (const [i, { u, z }] of flight.entries()) if (i > 0) expect(z, `at ${u.toFixed(3)}`).toBeGreaterThan(flight[i - 1].z);
  });

  it('goes at a speed that never jumps, from when it is first seen through the rim of the hole', () => {
    const path = new CameraPath();
    path.layout(aspect);
    const SCREEN = 0.01;
    const speeds: number[] = [];
    for (let s = screensAt(at(hall.tunnel.embers[0][0])); s < screensAt(at(hall.tunnel.light[1][0])); s += SCREEN) {
      const [before, after] = [s, s + SCREEN].map((screens) => path.hallPositionAt(uAtScreens(screens), new THREE.Vector3()).z);
      speeds.push(after - before);
    }
    speeds.slice(1).forEach((speed, i) => expect(Math.abs(Math.log(speed / speeds[i]))).toBeLessThan(0.12));
  });

  it('never sees a plate again that has left the picture', () => {
    for (let i = 0; i < flight[0].plates.length; i++) {
      const seen = flight.map((__, step) => isSeen(i, step));
      const first = seen.indexOf(true);
      if (first < 0) continue;
      const last = seen.lastIndexOf(true);
      expect(seen.slice(first, last + 1).every(Boolean), `plate ${i}`).toBe(true);
    }
  });

  it('has the archive itself before it all the way, and every plate of that only grows', () => {
    for (let i = 0; i < own; i++) {
      let largest = 0;
      for (const [step, { u, plates }] of flight.entries()) {
        const { size } = plates[i];
        expect(size, `plate ${i} at ${u.toFixed(3)}`).toBeGreaterThan(largest * (1 - TURNS));
        largest = Math.max(largest, size);
        if (step === 0) expect(isSeen(i, step), `plate ${i}`).toBe(true);
      }
    }
  });

  it('has left all others behind before they are taken away', () => {
    expect(flight[0].plates.length).toBeGreaterThan(2 * own);
    const last = flight.findLastIndex(({ plates }) => plates.length > own);
    for (let i = own; i < flight[last].plates.length; i++) expect(isSeen(i, last), `plate ${i}`).toBe(false);
    expect(flight.at(-1)?.plates).toHaveLength(own);
  });
});

describe('the tunnel', () => {
  const from = at(hall.tunnel.from);

  it('has no light on its walls while the hole is still seen', () => {
    const run = runAt(from, new CameraPath(), ALL_BLACK);
    expect(run?.light).toBeGreaterThanOrEqual(run?.lens ?? NaN);
  });

  it.each(Object.entries(SHAPES))('is seen before that in the black disc alone, whose rim overtakes no row of it, on a %s', (_, aspect) => {
    const see = fly(aspect);
    const [path, flight, camera] = [new CameraPath(), new LensFlight(), new THREE.PerspectiveCamera()];
    path.layout(aspect);
    flight.layout(aspect, path, at(hall.cut));
    const begins = at(hall.tunnel.embers[0][0]);
    expect(isTunnelThere(begins)).toBe(false);
    let most = Infinity;
    for (let u = begins + FRAME; u < from; u += FRAME) {
      expect(isTunnelThere(u)).toBe(true);
      path.poseHall(camera, u);
      const shadow = flight.shadowAt(u);
      const run = runAt(u, path, shadow);
      // seen from there, the near end of its nearest row is inside the disc
      expect(Math.atan2(RADIUS, run?.embers.beyond ?? 0)).toBeLessThan(shadow);
      // none comes back that was not there, and none goes before the lens is past it
      const { length } = see(u, shadow).plates;
      expect(length, `at ${u.toFixed(3)}`).toBeLessThanOrEqual(most);
      most = length;
    }
    expect(see(from, ALL_BLACK).plates.length).toBeLessThanOrEqual(most + 2 * PLATES_AROUND);
  });

  it('is lit to its far end before it begins to open', () => {
    const run = runAt(at(hall.unroll[0]), new CameraPath(), ALL_BLACK);
    // five rows and what lies between them, from the frame of the archive on
    expect(run?.light).toBeLessThan(-40);
  });
});

describe('the sky over the archive', () => {
  const flightAt = (u: number, time: number) => {
    const [path, flight, camera] = [new CameraPath(), new LensFlight(), new THREE.PerspectiveCamera()];
    path.layout(SHAPES.laptop);
    flight.layout(SHAPES.laptop, path, at(0));
    path.poseHall(camera, u);
    const placed = wakeSky(flight.inHall(u, camera, HALL_PLACE), u, time);
    return { twinkles: placed.twinkles, frame: placed.frame.elements.slice() };
  };
  /** degrees between two ways that it stands */
  const turned = (a: readonly number[], b: readonly number[]) =>
    THREE.MathUtils.radToDeg(Math.acos(Math.min(1, (a.reduce((sum, part, i) => sum + part * b[i], 0) - 1) / 2)));

  it('is on the move by itself where the film ends, slowly, and twinkles', () => {
    const [still, later] = [flightAt(FILM_END, TIME), flightAt(FILM_END, TIME + 10)];
    expect(still.twinkles).toBe(1);
    expect(turned(still.frame, later.frame)).toBeGreaterThan(0.5);
    expect(turned(still.frame, later.frame)).toBeLessThan(2);
  });

  it('stands as it was laid out in the still pictures, and all through the tunnel', () => {
    const [path, flight, camera] = [new CameraPath(), new LensFlight(), new THREE.PerspectiveCamera()];
    path.layout(SHAPES.laptop);
    flight.layout(SHAPES.laptop, path, at(0));
    path.poseHall(camera, FILM_END);
    expect(turned(flight.inHall(FILM_END, camera, HALL_PLACE).frame.elements, flightAt(FILM_END, TIME).frame)).toBeCloseTo(0);
    const inTunnel = at(hall.live[0]) - 0.1;
    expect(flightAt(inTunnel, TIME + 10)).toEqual(flightAt(inTunnel, TIME));
    expect(flightAt(inTunnel, TIME).twinkles).toBe(0);
  });
});
