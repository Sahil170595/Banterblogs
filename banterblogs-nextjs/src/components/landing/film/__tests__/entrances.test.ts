import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { SystemId } from '@/lib/ecosystem';
import { ACTS } from '../../acts';
import { thisSite } from '../acts';
import { LensFlight } from '../engine/lensFlight';
import { placeOf } from '../engine/light';
import { gradeAt } from '../engine/look';
import { CameraPath } from '../engine/path';
import { timedAct } from '../engine/timeline';
import { WideSky } from '../engine/wideSky';
import { MOUTH } from '../machines/banterpacks/measures';
import { distanceRun, onTrack } from '../machines/chimeraforge/probe';
import { ROOM } from '../machines/jarvisConsole/room';
import { DUCT, REACH } from '../machines/projectWyvern/common';

// How a machine comes into the picture, and where it stands while its words are
// read: the furnace behind the gateway's rim, the mast before the runner gets
// to it, the person before the bright band of the sky, the craft whole.

const { abs, asin, hypot, max, min, tan } = Math;
const NEAR = 0.05;
const STEP = 0.0025;
const CUT = timedAct('this-site').at(thisSite.hall.cut);

const FRAMES = [
  ['a laptop', 1440, 900],
  ['a very wide screen', 2560, 1080],
  ['a tablet', 820, 1180],
  ['a phone', 390, 844],
] as const;

const frameOf = (id: SystemId) => placeOf(timedAct(id)).frame;
const restOf = (id: SystemId): number => {
  const act = ACTS.find((one) => one.id === id);
  if (!act) throw new Error(`no act "${id}"`);
  return act.rest;
};
const steps = (from: number, to: number, step = STEP) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

describe.each(FRAMES)('on %s', (_, width, height) => {
  const aspect = width / height;
  const path = new CameraPath();
  path.layout(aspect);
  const camera = new THREE.PerspectiveCamera(50, aspect, NEAR, 400);
  const look = (u: number) => {
    path.pose(camera, u);
    camera.updateMatrixWorld();
  };
  /** where a point of a machine is in the picture, -1 to 1 from the left, and how far off; null behind the lens */
  const placeIn = (id: SystemId | null, x: number, y: number, z: number) => {
    const point = new THREE.Vector3(x, y, z);
    if (id) point.applyMatrix4(frameOf(id));
    const away = -point.clone().applyMatrix4(camera.matrixWorldInverse).z;
    return away < NEAR ? null : { across: point.project(camera).x, away };
  };

  it('leaves the gateway through its mouth, clear of the rim', () => {
    /** the ring round the mouth: its radii, and where it starts and ends beside it */
    const RIM = { inner: 1.46, outer: 2.29, front: MOUTH - 0.16, back: MOUTH + 0.4 };
    const SPARE = 0.12;
    const intoGateway = frameOf('banterpacks').clone().invert();
    let isOut = false;
    for (const u of steps(1.8, 2.12)) {
      look(u);
      const eye = camera.position.clone().applyMatrix4(intoGateway);
      const reach = NEAR * hypot(1, tan(THREE.MathUtils.degToRad(camera.fov / 2)) * hypot(1, aspect));
      const from = hypot(eye.x, eye.y);
      const away = hypot(max(RIM.inner - from, 0, from - RIM.outer), max(RIM.front - eye.z, 0, eye.z - RIM.back));
      expect(away - reach, `at ${u}`).toBeGreaterThan(SPARE);
      isOut ||= eye.z < RIM.front && from < RIM.inner;
    }
    expect(isOut).toBe(true);
  });

  it('has the furnace in the picture by the time the rim has gone by', () => {
    const rimAt = (u: number) => {
      look(u);
      return placeIn('banterpacks', 1.46, 0.5, MOUTH - 0.16);
    };
    const gone = steps(1.95, 2.1).find((u) => abs(rimAt(u)?.across ?? 2) > 1);
    if (gone === undefined) throw new Error('the rim never leaves');
    look(gone);
    expect(abs(placeIn('banterhearts', 0, 0, 0)?.across ?? 2)).toBeLessThan(0.75);
  });

  it('brings the mast in small and slowly, before the runner has got to it', () => {
    const WINDOW = 0.05;
    /** share of the picture's width that the tower may cross in that much of the scroll */
    const MOST = 0.22;
    const mastAt = (u: number) => {
      look(u);
      return placeIn('echo', 0, 0.8, 0);
    };
    const IN = 0.8;
    const enters = steps(5.95, 6.3).find((u) => abs(mastAt(u)?.across ?? 2) < IN) ?? 0;
    expect(enters).toBeGreaterThan(6);
    expect(enters).toBeLessThan(6.17);
    expect(mastAt(enters)?.away ?? 0).toBeGreaterThan(10);
    for (const u of steps(enters, 6.4)) {
      const crossed = abs((mastAt(u + WINDOW)?.across ?? 2) - (mastAt(u)?.across ?? 2)) / 2;
      expect(crossed, `from ${u}`).toBeLessThan(MOST);
    }

    const { scene, from, length } = timedAct('chimeraforge');
    if (!scene.machine) throw new Error('the accelerator is not on stage');
    const [starts, ends] = scene.machine.action;
    const turned = new THREE.Matrix4().makeRotationY(scene.machine.turn ?? 0);
    /** the runner less the tower: below 0 it is still to the left of it */
    const past = (u: number) => {
      const { x, y, z } = onTrack(distanceRun(((u - from) / length - starts) / (ends - starts)));
      const mast = mastAt(u);
      const at = new THREE.Vector3(x, y, z).applyMatrix4(turned);
      const runner = placeIn('chimeraforge', at.x, at.y, at.z);
      if (!mast || !runner) throw new Error(`nothing to see at ${u}`);
      return { by: runner.across - mast.across, isBehind: runner.away > mast.away };
    };
    expect(past(enters).by).toBeLessThan(0);
    const crossing = steps(enters, 6.3).find((u) => past(u).by > 0) ?? 0;
    expect(crossing).toBeGreaterThan(6.14);
    expect(past(crossing).isBehind).toBe(true);
  });

  it('has the person at the rail stand before the bright band of the sky, and never stands still itself', () => {
    /** how high the middle of the person's head is, in the bridge's own units */
    const HEAD = 0.516;
    /** degrees under the plane of the galaxy: the bright clouds there. Along the plane itself lies black dust */
    const BRIGHT = [3.5, 7];
    const flight = new LensFlight();
    flight.layout(aspect, path, CUT);
    const wideSky = new WideSky();
    wideSky.layout(aspect, CUT);
    const [x, z] = ROOM.figure;
    const head = new THREE.Vector3(x, HEAD, z).applyMatrix4(frameOf('jarvis-console'));
    /** from the lens to the middle of the film's world, straight ahead through the window */
    const away: number[] = [];
    for (const u of steps(4.5, 4.92, 0.02)) {
      look(u);
      const sky = flight.at(u, camera);
      wideSky.turn(sky, gradeAt('wideSky', u), u, camera);
      const behind = head.clone().sub(camera.position).normalize().applyMatrix3(sky.frame.clone().transpose());
      const under = -THREE.MathUtils.radToDeg(asin(behind.z));
      expect(under, `at ${u}`).toBeGreaterThan(BRIGHT[0]);
      expect(under, `at ${u}`).toBeLessThan(BRIGHT[1]);
      away.push(camera.position.length());
    }
    const goesIn = away.slice(1).map((distance, i) => away[i] - distance);
    expect(min(...goesIn)).toBeGreaterThan(0.005);
  });

  it('shows the whole craft while its words are read', () => {
    /** the page's rail stands to the right of this at the width where it has one */
    const clear = width >= 1024 ? 1 - (2 * 88) / width : 1;
    look(restOf('project-wyvern'));
    for (const side of [-1, 1]) {
      const edge = side * (REACH + DUCT);
      const across = placeIn('project-wyvern', edge, 0, REACH)?.across ?? 2;
      expect(across).toBeGreaterThan(-1);
      expect(across).toBeLessThan(clear);
    }
  });
});
