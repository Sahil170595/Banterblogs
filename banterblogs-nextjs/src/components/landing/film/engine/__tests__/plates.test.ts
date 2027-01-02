import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { thisSite } from '../../acts';
import { packAssemblies, setDetail, unpackParts } from '../../kit';
import { isInstanced } from '../../kit/flags';
import { MACHINES } from '../../machines';
import { rig as archiveRig } from '../../machines/archive';
import { standInMaterials } from '../../materials/standIns';
import { CameraPath } from '../path';
import { Plates, answerOf, pickPlate, rayThrough, swing } from '../plates';
import { FILM_END, timedAct } from '../timeline';

// The archive as the last frames of the film have it, seen through their own
// camera. What is picked is held against the plates' real triangles.

const FRAME = 1 / 60;
/** ms, for the tests that go over the whole picture or every plate */
const SLOW = 60_000;
const { at } = timedAct('this-site');
const [OPENS, OPEN] = thisSite.hall.live.map(at);
const FLOOR = 1;
const SHAPES = [
  ['a laptop', 1440, 900],
  ['a wide screen', 2560, 1080],
  ['an upright tablet', 820, 1180],
  ['a phone', 390, 844],
] as const;

setDetail(0.5);
const counts = { reports: REPORTS.COUNT, measurements: MEASUREMENTS.COUNT };
const packed = packAssemblies(MACHINES.archive.build({ detail: 0.5, counts }));

function lastFrame(aspect: number, u = FILM_END) {
  const rig = archiveRig(unpackParts(packed), standInMaterials(), { counts, letters: null });
  const hall = new THREE.Group();
  hall.position.set(0, thisSite.hall.height, -thisSite.hall.distance);
  hall.rotation.y = Math.PI;
  hall.add(rig.root);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 400);
  const path = new CameraPath();
  path.layout(aspect);
  const plates = new Plates();
  plates.take(rig.plates, rig.root.matrixWorld);
  let shown = u;
  const draw = () => {
    plates.pose(shown, 12);
    rig.update(FLOOR, 12, 0, plates);
    path.poseHall(camera, shown);
    plates.bend(camera);
    hall.updateMatrixWorld(true);
    return plates.look(camera);
  };
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += FRAME) {
      plates.step(FRAME);
      draw();
    }
    return draw();
  };
  // every material a plate is made of, but not the lettering and the light on it
  const solid: THREE.InstancedMesh[] = [];
  rig.root.traverse((object) => {
    if (isInstanced(object) && object.count === counts.reports && object.renderOrder === 0) solid.push(object);
  });
  /** which plate's triangles are there */
  const seenAt = (point: { x: number; y: number }) => {
    const ray = new THREE.Raycaster();
    rayThrough(camera, point, ray.ray);
    for (const mesh of solid) mesh.boundingSphere = null;
    return ray.intersectObjects(solid)[0]?.instanceId ?? null;
  };
  /** the middle of a plate's face in the picture */
  const middleOf = (index: number) => {
    const matrix = rig.plates.matrixAt(index, new THREE.Matrix4()).premultiply(rig.root.matrixWorld);
    const { x, y, z } = new THREE.Vector3().applyMatrix4(matrix).project(camera);
    return { x: (x + 1) / 2, y: (1 - y) / 2, isInView: Math.abs(x) < 1 && Math.abs(y) < 1 && z < 1 };
  };
  draw();
  return { rig, camera, plates, draw, run, seenAt, middleOf, to: (next: number) => void (shown = next) };
}

describe.each(SHAPES)('the plate under the pointer, on %s', (_, width, height) => {
  const aspect = width / height;

  it('is the one that is seen there, all over the picture', () => {
    const { rig, camera, seenAt } = lastFrame(aspect);
    const ray = new THREE.Ray();
    // a plate is picked as if its corners were not rounded: that is worth two pixels at most
    const beside = [0, 1, -1, 2, -2].flatMap((x) => [0, 1, -1, 2, -2].map((y) => ({ x: x / width, y: y / height })));
    let onPlates = 0;
    const wrong: string[] = [];
    for (let x = 0.0125; x < 1; x += 0.04) {
      for (let y = 0.0125; y < 1; y += 0.0125) {
        if (seenAt({ x, y }) === null) continue;
        onPlates++;
        const picked = pickPlate(rayThrough(camera, { x, y }, ray), rig.plates, rig.root.matrixWorld);
        // whoever stands there hides a part of the plate behind them
        if (picked === rig.plates.person.plate) continue;
        const isSeen = beside.some((by) => seenAt({ x: x + by.x, y: y + by.y }) === picked);
        if (!isSeen) wrong.push(`${picked} at ${x.toFixed(4)} ${y.toFixed(4)}`);
      }
    }
    expect(wrong, `of ${onPlates}`).toEqual([]);
    expect(onPlates).toBeGreaterThan(200);
  }, SLOW);

  it('is each of those in view, by the middle of its face, and still is once it has risen', () => {
    const { plates, run, draw, middleOf, rig } = lastFrame(aspect);
    let inView = 0;
    for (let index = 0; index < rig.plates.count; index++) {
      plates.point = null;
      run(1.5);
      const { isInView, ...point } = middleOf(index);
      if (!isInView) continue;
      inView++;
      plates.point = point;
      expect(draw()?.index).toBe(index);
      expect(run(1)?.index).toBe(index);
    }
    // a phone has the middle of the floor
    expect(inView).toBeGreaterThan(width > 600 ? rig.plates.count - 1 : 20);
  }, SLOW);

  it('is where the frame says it is', () => {
    const { plates, run, middleOf, rig } = lastFrame(aspect);
    const { person } = rig.plates;
    plates.point = middleOf(person.plate);
    const plate = run(1);
    const middle = middleOf(person.plate);
    if (!plate) throw new Error('nothing was picked');
    const [farLeft, farRight, nearRight, nearLeft] = plate.corners;
    expect(farLeft.x).toBeLessThan(farRight.x);
    expect(nearLeft.x).toBeLessThan(nearRight.x);
    expect(farLeft.y).toBeLessThan(middle.y);
    expect(nearLeft.y).toBeGreaterThan(middle.y);
  });
});

describe('the last frame', () => {
  /** px that the page's rail takes at the right edge, from this width on */
  const RAIL = { from: 1024, width: 88 };

  it.each([
    [1440, 900],
    [1366, 768],
    [1280, 800],
    [1024, 768],
    [1920, 1080],
    [2560, 1080],
    [1280, 540],
    [1024, 520],
    [820, 1180],
    [768, 1024],
  ])('has every plate where a pointer reaches it, at %i x %i', (width, height) => {
    const { middleOf, rig } = lastFrame(width / height);
    const clear = width < RAIL.from ? width : width - RAIL.width;
    const middles = Array.from({ length: rig.plates.count }, (_, index) => ({ index, ...middleOf(index) }));
    expect(middles.filter(({ x, isInView }) => !isInView || x * width > clear)).toEqual([]);
  });
});

describe('a plate', () => {
  it('is not let go at its near edge as it rises from under the pointer', () => {
    const { plates, run, draw, middleOf, rig, camera } = lastFrame(1.6);
    const index = rig.plates.person.plate - 1;
    // just inside the near edge as it lies
    const near = new THREE.Vector3(0, 0, rig.plates.corners[2].z - 0.04);
    near.applyMatrix4(rig.plates.matrixAt(index, new THREE.Matrix4())).applyMatrix4(rig.root.matrixWorld).project(camera);
    plates.point = { x: (near.x + 1) / 2, y: (1 - near.y) / 2 };
    expect(draw()?.index).toBe(index);
    const picked = new Set<number | undefined>();
    for (let i = 0; i < 60; i++) picked.add(run(FRAME)?.index);
    expect([...picked]).toEqual([index]);
    expect(middleOf(index).isInView).toBe(true);
  });

  it('belongs to whoever stands on it', () => {
    const { plates, draw, rig, camera } = lastFrame(1.6);
    const { person } = rig.plates;
    const head = new THREE.Vector3((person.body.min.x + person.body.max.x) / 2, person.body.max.y - 0.05, person.body.max.z - 0.1);
    head.applyMatrix4(rig.plates.matrixAt(person.plate, new THREE.Matrix4())).applyMatrix4(rig.root.matrixWorld).project(camera);
    plates.point = { x: (head.x + 1) / 2, y: (1 - head.y) / 2 };
    expect(draw()?.index).toBe(person.plate);
  });

  it('is found between two of them too, and nowhere off the floor', () => {
    const { rig, camera, middleOf } = lastFrame(1.6);
    const pick = (point: { x: number; y: number }) => pickPlate(rayThrough(camera, point, new THREE.Ray()), rig.plates, rig.root.matrixWorld);
    const [left, right] = [rig.plates.person.plate - 2, rig.plates.person.plate - 1].map(middleOf);
    for (let share = 0; share <= 1; share += 0.02) {
      const point = { x: left.x + (right.x - left.x) * share, y: left.y + (right.y - left.y) * share };
      expect(pick(point), `${share}`).not.toBeNull();
    }
    expect(pick({ x: 0.5, y: 0.1 })).toBeNull();
    expect(pick({ x: 0.02, y: 0.98 })).toBeNull();
  });
});

describe('what the plates do', () => {
  it('rises, with those beside it a little, and settles to where it was', () => {
    const { plates, run, middleOf } = lastFrame(1.6);
    const picked = 47;
    const rest = [...plates.rise];
    plates.point = middleOf(picked);
    run(2);
    expect(plates.rise[picked]).toBeCloseTo(1, 2);
    expect(plates.light[picked]).toBeCloseTo(1, 2);
    const beside = plates.rise[picked - 1];
    expect(beside).toBeGreaterThan(0.05);
    expect(beside).toBeLessThan(0.3);
    expect(plates.rise[0]).toBe(0);
    expect(plates.isRestless).toBe(false);
    plates.point = null;
    run(3);
    expect(Array.from(plates.rise)).toEqual(rest);
    expect(plates.isRestless).toBe(false);
  });

  it('is the same however often it is drawn', () => {
    const after = (dt: number) => {
      let spring = { value: 0, speed: 0 };
      for (let t = 0; t < 0.4 - 1e-9; t += dt) spring = swing(spring, 1, { period: 0.6, damping: 0.7 }, dt);
      return spring.value;
    };
    expect(after(0.1)).toBeCloseTo(after(1 / 240), 9);
  });

  it('is felt by the neighbours alone, less the further off they are', () => {
    const places = [0, 1, 2, 3].map((across) => ({ across, along: 0 }));
    const [own, next, second, third] = places.map((_, i) => answerOf(places, i, 0));
    expect(own).toBe(1);
    expect(next).toBeGreaterThan(second);
    expect(second).toBeGreaterThan(third);
    expect(third).toBe(0);
    expect(answerOf(places, 1, null)).toBe(0);
  });

  it('never happens on the way through: not before the last plate lies flat', () => {
    const { plates, draw, middleOf, run, to } = lastFrame(1.6);
    expect(OPENS).toBeGreaterThanOrEqual(at(thisSite.hall.unroll[1]));
    plates.point = middleOf(47);
    to(OPENS);
    expect(run(1)).toBeUndefined();
    expect(Math.max(...plates.rise.filter((_, i) => i !== 49))).toBe(0);
    to(OPEN);
    expect(run(1)?.index).toBe(47);
    // and it lies down again as the reader scrolls back
    to(OPENS);
    expect(draw()).toBeUndefined();
    expect(plates.rise[47]).toBe(0);
  });

  it('has the plate under the person lit from the start of the last frame, as a function of the scroll', () => {
    const { plates, rig, draw, to, run, middleOf } = lastFrame(1.6);
    const { plate } = rig.plates.person;
    const lit = (u: number) => {
      to(u);
      draw();
      return plates.isAny ? plates.light[plate] : 0;
    };
    const [invites, invited] = thisSite.hall.invites.map(at);
    expect(lit(invites)).toBe(0);
    expect(lit(invited)).toBeGreaterThan(0.4);
    expect(lit(invites)).toBe(0);
    // it is an invitation, and gives way to what the reader picks
    to(FILM_END);
    const alone = lit(FILM_END);
    plates.point = middleOf(plate - 3);
    run(2);
    expect(plates.light[plate]).toBeLessThan(alone / 2);
  });

  it('is nothing at all where nobody can pick one', () => {
    const { plates, draw, middleOf } = lastFrame(1.6);
    plates.isOffered = false;
    plates.point = middleOf(47);
    expect(draw()).toBeUndefined();
    expect(plates.isAny).toBe(false);
  });
});

describe('the flight to a plate', () => {
  it('goes to it and comes back to the film’s own camera', () => {
    const { plates, run, middleOf, camera } = lastFrame(1.6);
    const from = camera.position.clone();
    plates.point = middleOf(13);
    run(0.2);
    plates.flyAt(13);
    run(0.15);
    const early = camera.position.distanceTo(from);
    expect(early).toBeGreaterThan(1);
    // what is under the pointer on the way there changes nothing
    expect(run(1.5)?.index).toBe(13);
    const { x, y } = middleOf(13);
    expect(Math.hypot(x - 0.5, y - 0.5)).toBeLessThan(0.12);
    plates.flyAt(null);
    run(4);
    expect(camera.position.distanceTo(from)).toBeLessThan(1e-6);
    expect(plates.flight.isUnderway).toBe(false);
  });

  it.each(SHAPES)('never loses the plate from view on the way, on %s', (_, width, height) => {
    const { plates, run, middleOf, rig } = lastFrame(width / height);
    for (let index = 0; index < rig.plates.count; index++) {
      if (!middleOf(index).isInView) continue;
      plates.flyAt(index);
      let off = Infinity;
      for (let t = 0; t < 0.7; t += 0.05) {
        run(0.05);
        const { x, y } = middleOf(index);
        const now = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5));
        expect(now, `plate ${index} after ${t.toFixed(2)} s`).toBeLessThan(Math.max(0.5, off));
        off = now;
      }
      expect(off, `plate ${index}`).toBeLessThan(0.15);
      plates.flyAt(null);
      run(3);
    }
  }, SLOW);

  it('is not made to a plate that is not there', () => {
    const { plates } = lastFrame(1.6);
    plates.flyAt(REPORTS.COUNT);
    plates.flyAt(-1);
    expect(plates.flight.isUnderway).toBe(false);
  });
});
