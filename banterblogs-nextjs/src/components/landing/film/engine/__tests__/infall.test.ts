import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { gateway } from '../../acts';
import type { Vec3 } from '../../kit';
import { BEACONS } from '../../machines/banterpacks/lights';
import { PYLON_X, mastTop } from '../../machines/banterpacks/measures';
import { fitFor } from '../fit';
import { ROUND } from '../galaxy/sagittarius';
import { CIRCLE, createInfall, layInfall, offAt } from '../infall';
import { LensFlight } from '../lensFlight';
import { LineUpOrbit } from '../lineUp';
import { CameraPath, forShape, isTall } from '../path';
import { timedAct } from '../timeline';

// The call to the core, in the picture of every window: out of its port in the gateway, clear of the lamps there, in one
// curve that bends towards the hole all along, round that the way the gas goes, and gone before it could shine on the
// black disc.

const act = timedAct('gateway');
const { steps, out, leave } = gateway.lineUp.calls;
/** the sentence is told to its end, and its lines are still there */
const TOLD = act.at((steps.core[1] + out[0]) / 2);
/** while any of it can be seen: from when it is drawn until the lens has set off at the hole and it is gone */
const SEEN = Array.from({ length: 9 }, (_, i) => act.at(THREE.MathUtils.lerp(steps.core[0], out[1], i / 8)));
/** on the masts, on the crown between them, and on top of the drum */
const [RIGHT, LEFT, , , CROWN, DRUM] = BEACONS;
/** From the line to a lamp or a mast, in pixels: in an upright window half of its bright core and half of a lamp, in a wide one with its glow. */
const CLEAR = { upright: 2.5, wide: 8 };
/** and to the farther mast, which it passes behind: with most of its glow */
const CLEAR_OF_MAST = { upright: 6, wide: 8 };

/** The line-up in a window of this size, at u. */
function lineIn(width: number, height: number, u = TOLD) {
  const aspect = width / height;
  const [path, lineUp, flight] = [new CameraPath(), new LineUpOrbit(), new LensFlight()];
  path.layout(aspect, fitFor({ width, height }));
  lineUp.layout(aspect, path);
  flight.layout(aspect, path, timedAct('this-site').at(0));
  const camera = new THREE.PerspectiveCamera(30, aspect, 0.05, 400);
  path.pose(camera, u);
  const core = flight.coreFor(u, camera);
  lineUp.fly(camera, core, u);
  camera.updateMatrixWorld();
  const gate = new THREE.Group();
  const stand = lineUp.standingAt('banterpacks', u, gate.position);
  if (!stand) throw new Error('the gateway is not in the line-up');
  gate.rotation.y = stand.heading;
  gate.scale.setScalar(stand.scale);
  gate.updateMatrixWorld(true);

  const shadow = flight.shadowAt(u);
  const { at, faces: looks, tight } = forShape(leave, aspect);
  const port = new THREE.Vector3(...at).applyMatrix4(gate.matrixWorld);
  const faces = new THREE.Vector3(...looks).transformDirection(gate.matrixWorld);
  const { way, sunk } = createInfall();
  layInfall({ way, sunk }, port, tight, { camera: camera.position, core, shadow });
  const places = way.map(({ x, y, z }) => new THREE.Vector3(x, y, z));
  /** in pixels, from the upper left corner */
  const pixel = (place: THREE.Vector3) => {
    const { x, y } = place.clone().project(camera);
    return new THREE.Vector2(((x + 1) / 2) * width, ((1 - y) / 2) * height);
  };
  /** in radii of the black disc from its middle */
  const off = places.map((place) => place.clone().sub(camera.position).angleTo(core) / shadow);
  const line = places.map(pixel);
  const hole = pixel(camera.position.clone().add(core));
  const onGate = (place: Vec3) => new THREE.Vector3(...place).applyMatrix4(gate.matrixWorld);
  return { camera, port, faces, way, sunk, places, off, line, hole, onGate, pixel };
}

/** How sharply the line turns at each of its inner points: radians in a pixel, + for clockwise. */
const bendsOf = (line: readonly THREE.Vector2[]) =>
  line.slice(2).map((next, i) => {
    const [before, after] = [line[i + 1].clone().sub(line[i]), next.clone().sub(line[i + 1])];
    // down is positive here, so what turns clockwise has a positive product
    return (2 * Math.asin(before.cross(after) / before.length() / after.length())) / (before.length() + after.length());
  });

/** From a point to the nearest of a line, in pixels. */
const toLine = (point: THREE.Vector2, line: readonly THREE.Vector2[]) =>
  Math.min(
    ...line.slice(1).map((end, i) => {
      const way = end.clone().sub(line[i]);
      const along = THREE.MathUtils.clamp(point.clone().sub(line[i]).dot(way) / way.lengthSq(), 0, 1);
      return line[i].clone().addScaledVector(way, along).distanceTo(point);
    }),
  );

describe('light that winds onto a circle about a black hole', () => {
  it('goes the way that general relativity has for it', () => {
    // u'' + u = 3/2 R u², where u is one over the distance and R the radius of the hole
    const radius = CIRCLE / ROUND;
    const STEP = 1e-3;
    const u = (round: number) => 1 / offAt(round);
    for (const round of [0.3, 0.8, 1.5, 2.5, 4]) {
      const bend = (u(round + STEP) - 2 * u(round) + u(round - STEP)) / STEP ** 2;
      expect(bend + u(round), `${round}`).toBeCloseTo(1.5 * radius * u(round) ** 2, 5);
    }
    expect(offAt(20)).toBeCloseTo(CIRCLE, 6);
  });
});

describe.each([
  [1440, 900],
  [1024, 768],
  [2560, 1080],
  [900, 1100],
  [820, 1180],
  [768, 1024],
  [390, 844],
  [360, 800],
])('the call to the core at %i x %i', (width, height) => {
  const { camera, port, faces, way, sunk, places, off, line, hole, onGate, pixel } = lineIn(width, height);
  const isUpright = isTall(width / height);

  it('leaves by a port that is seen from here, and not into the drum', () => {
    expect(places[0].distanceTo(port)).toBeLessThan(1e-3);
    expect(faces.dot(camera.position.clone().sub(port).normalize())).toBeGreaterThan(0.4);
    const up = port.clone().add(faces).project(camera).sub(port.clone().project(camera));
    const leaves = line[1].clone().sub(line[0]);
    const angle = new THREE.Vector2(up.x * camera.aspect, -up.y).angleTo(leaves);
    // in an upright window it goes off to the side
    expect(Math.min(angle, 2 * Math.PI - angle)).toBeLessThan(Math.PI / (isUpright ? 2 : 4));
  });

  it('is one line without a corner', () => {
    const turns = line.slice(2).map((next, i) => {
      const angle = line[i + 1].clone().sub(line[i]).angleTo(next.clone().sub(line[i + 1]));
      return Math.min(angle, 2 * Math.PI - angle);
    });
    expect(Math.max(...turns)).toBeLessThan(0.2);
  });

  // Nothing that falls or shines near a black hole curves away from it. There is no exception, in any window.
  it('bends towards the hole all along, for as long as it is seen', () => {
    for (const u of SEEN) for (const bend of bendsOf(lineIn(width, height, u).line)) expect(bend, `${u}`).toBeGreaterThan(0);
  });

  it('bends the more the nearer the hole it is, until it is as good as on its circle', () => {
    const bends = bendsOf(line).filter((_, i) => off[i + 1] > 1.2 * CIRCLE);
    bends.slice(1).forEach((bend, i) => expect(bend).toBeGreaterThan(bends[i]));
    expect(bends[bends.length - 1]).toBeGreaterThan(5 * bends[0]);
  });

  it('keeps clear of the lamps on the gateway', () => {
    const clear = isUpright ? CLEAR.upright : CLEAR.wide;
    // in an upright window the one on the drum stands behind the mast
    for (const lamp of [RIGHT, LEFT, CROWN, ...(isUpright ? [] : [DRUM])]) expect(toLine(pixel(onGate(lamp)), line)).toBeGreaterThan(clear);
  });

  it('keeps clear of the masts, or passes behind the nearer one', () => {
    const [left, right] = [-1, 1].map((side) => [onGate([side * PYLON_X, 0, 0]), onGate(mastTop(side))]);
    const nearest = ([foot, top]: THREE.Vector3[]) =>
      Math.min(...Array.from({ length: 21 }, (_, i) => toLine(pixel(foot.clone().lerp(top, i / 20)), line)));
    expect(nearest(left)).toBeGreaterThan(isUpright ? CLEAR_OF_MAST.upright : CLEAR_OF_MAST.wide);
    if (!isUpright) expect(nearest(right)).toBeGreaterThan(CLEAR_OF_MAST.wide);
    else {
      const top = pixel(right[1]);
      const passes = line.findIndex(({ x }) => x < top.x);
      expect(places[passes].distanceTo(camera.position)).toBeGreaterThan(right[1].distanceTo(camera.position));
    }
  });

  it('goes round the hole clockwise, more than half a turn, ever nearer', () => {
    const near = line.filter((_, i) => off[i] < 1.9).map((place) => place.clone().sub(hole));
    // down is positive here, so an angle that grows goes clockwise
    const turns = near.slice(1).map((place, i) => near[i].cross(place) / (near[i].length() * place.length()));
    for (const turn of turns) expect(turn).toBeGreaterThan(0);
    expect(turns.reduce((sum, turn) => sum + Math.asin(turn), 0)).toBeGreaterThan(Math.PI);
    off.slice(1).forEach((distance, i) => expect(distance).toBeLessThan(off[i]));
  });

  it('never lies on the black disc, and has gone out at the end', () => {
    expect(Math.min(...off)).toBeGreaterThan(1.05);
    expect(sunk[0]).toBe(0);
    expect(sunk.at(-1)).toBe(1);
    sunk.slice(1).forEach((gone, i) => expect(gone).toBeGreaterThanOrEqual(sunk[i]));
  });

  it('goes away from the lens all along, and light takes the longer the nearer the hole it is', () => {
    const far = places.map((place) => place.distanceTo(camera.position));
    far.slice(1).forEach((distance, i) => expect(distance).toBeGreaterThan(far[i]));
    const pace = (i: number) => (way[i + 1].w - way[i].w) / line[i + 1].distanceTo(line[i]);
    expect(pace(line.length - 2)).toBeGreaterThan(1.8 * pace(0));
  });
});
