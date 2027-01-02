import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { screensAt, uAtScreens } from '../../pace';
import { CameraPath } from '../engine/path';
import { timedAct } from '../engine/timeline';
import { LEAF } from '../machines/chimeradroid/dock';
import { LAYER_NAMES, apart, carriageOffset, facingAt, isShut, layerAt } from '../machines/chimeradroid/opening';
import { flightAt, legsIn } from '../machines/projectWyvern/flight';

// From Echo to the dive: how the handset opens, how the craft leads the way
// down, and how the lens gets from one to the next.

const EVERY = Array.from({ length: 201 }, (_, i) => i / 200);

describe('the handset', () => {
  it('comes shut, opens once, and stays open', () => {
    const depth = (action: number) => layerAt('glass', action) - layerAt('back', action);
    expect(isShut(0.3)).toBe(true);
    expect(depth(0)).toBeLessThan(0.25);
    expect(depth(0.3)).toBe(depth(0));
    expect(depth(0.65)).toBeGreaterThan(4);
    expect(depth(1)).toBeGreaterThanOrEqual(depth(0.65));
  });

  it('keeps its layers in order, and their carriages from running into each other', () => {
    const order = LAYER_NAMES.filter((name) => ['glass', 'display', 'frame', 'board', 'back'].includes(name));
    for (const action of EVERY) {
      for (const [i, name] of order.slice(1).entries()) {
        expect(layerAt(name, action), `${name} at ${action}`).toBeLessThan(layerAt(order[i], action));
      }
      const carriages = LAYER_NAMES.map((name) => layerAt(name, action) + carriageOffset(name));
      for (const [i, z] of carriages.slice(1).entries()) {
        expect(carriages[i] - z, `${LAYER_NAMES[i + 1]} at ${action}`).toBeGreaterThan(LEAF - 1e-9);
      }
    }
  });

  it('lets a layer run a little too far before it rests', () => {
    const farthest = Math.max(...EVERY.map((action) => apart(action, 0)));
    expect(farthest).toBeGreaterThan(1);
    expect(farthest).toBeLessThan(1.03);
    expect(apart(1, 0)).toBe(1);
  });
});

describe('the craft', () => {
  it('hangs over its pad before it leaves, and again once nobody can see it leave', () => {
    const still = { x: 0, y: 0, z: 0, yaw: 0, dip: 0, roll: 0 };
    expect(flightAt(0.5)).toEqual(still);
    expect(flightAt(1)).toEqual(still);
    expect(legsIn(1)).toBe(0);
  });

  it('goes off ahead of the lens, nose down and legs drawn in, and leaves to the left', () => {
    const lead = flightAt(0.76);
    expect(lead.z).toBeLessThan(-6);
    expect(lead.dip).toBeGreaterThan(0.2);
    expect(Math.cos(lead.yaw), 'tail to the lens').toBeLessThan(-0.95);
    expect(legsIn(0.76)).toBe(1);
    const gone = flightAt(0.89);
    expect(gone.x).toBeLessThan(-15);
  });
});

const FRAMES = [
  ['a laptop', 1440 / 900],
  ['a very wide screen', 2560 / 1080],
  ['a tablet', 820 / 1180],
  ['a phone', 390 / 844],
] as const;

describe.each(FRAMES)('the lens, on %s', (_, aspect) => {
  const path = new CameraPath();
  path.layout(aspect);
  const camera = new THREE.PerspectiveCamera(50, aspect);
  const poseAt = (u: number) => {
    path.pose(camera, u);
    camera.updateMatrixWorld();
    return { at: camera.position.clone(), towards: camera.getWorldDirection(new THREE.Vector3()) };
  };

  it.each([
    ['from the gateway to the furnace', 1.78, 2.2],
    ['from the accelerator to the mast', 5.93, 6.35],
    ['from Echo to the handset', 6.86, 7.2],
    ['from the handset to the pad', 7.64, 8.12],
    ['from the pad into the dive', 8.4, 8.95],
  ])('spreads its way %s over the scroll', (_name, from, to) => {
    const STEP = 0.005;
    const WINDOW = 0.05;
    const MOST = 0.34;
    const start = screensAt(from);
    const poses = Array.from({ length: Math.round((screensAt(to) - start) / STEP) + 1 }, (_, i) => poseAt(uAtScreens(start + i * STEP)));
    const steps = poses.slice(1).map((pose, i) => ({
      moved: pose.at.distanceTo(poses[i].at),
      turned: pose.towards.angleTo(poses[i].towards),
    }));
    for (const what of ['moved', 'turned'] as const) {
      const sum = (list: typeof steps) => list.reduce((total, step) => total + step[what], 0);
      const wide = Math.round(WINDOW / STEP);
      const most = Math.max(...steps.map((_step, i) => sum(steps.slice(i, i + wide))));
      expect(most / sum(steps), what).toBeLessThan(MOST);
    }
  });

  it('goes through the handset between the board’s shield and the chassis, touching neither', () => {
    const { scene, from, length } = timedAct('chimeradroid');
    if (!scene.machine) throw new Error('the handset is not on stage');
    const { place, action: runs } = scene.machine;
    const orbit = new THREE.Object3D();
    const bearing = THREE.MathUtils.degToRad(place.bearing);
    orbit.position.set(Math.sin(bearing) * place.distance, place.height, Math.cos(bearing) * place.distance);
    orbit.rotation.y = bearing;
    const HALF_WIDTH = 0.85;
    const ROOM = 0.15;
    let inside = 0;
    for (let u = 7.68; u < 7.9; u += 0.002) {
      const action = ((u - from) / length - runs[0]) / (runs[1] - runs[0]);
      orbit.rotation.y = bearing + facingAt(action);
      orbit.updateMatrixWorld();
      const eye = orbit.worldToLocal(poseAt(u).at);
      if (Math.abs(eye.x) > HALF_WIDTH) continue;
      inside++;
      expect(eye.z, `at ${u}`).toBeGreaterThan(layerAt('shield', action) + ROOM);
      expect(eye.z, `at ${u}`).toBeLessThan(layerAt('frame', action) - ROOM);
    }
    expect(inside).toBeGreaterThan(5);
  });

  it('goes over into the dive without a jolt', () => {
    const STEP = 0.005;
    const steps = Array.from({ length: 40 }, (_step, i) =>
      poseAt(8.86 + (i + 1) * STEP).at.distanceTo(poseAt(8.86 + i * STEP).at),
    );
    for (const [i, step] of steps.slice(1).entries()) {
      expect(step / steps[i], `at ${8.86 + i * STEP}`).toBeGreaterThan(0.8);
      expect(step / steps[i], `at ${8.86 + i * STEP}`).toBeLessThan(1.25);
    }
  });
});
