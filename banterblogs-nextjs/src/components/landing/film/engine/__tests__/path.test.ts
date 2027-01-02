import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { thisSite } from '../../acts';
import { GRADE } from '../../acts/scene';
import { gradeAt } from '../look';
import { CameraPath, isTall, widen } from '../path';
import { FILM_END, TIMELINE, timedAct } from '../timeline';

const LAPTOP = 1.6;
const PHONE = 390 / 844;

const laidOut = (aspect: number) => {
  const path = new CameraPath();
  path.layout(aspect);
  return path;
};

describe('the lens', () => {
  it('is left alone where the frame is as wide as the shot, or as tall', () => {
    expect(widen(30, 1.55)).toBe(30);
    expect(widen(30, 2.4)).toBe(30);
    expect(widen(30, 0.5)).toBe(30);
  });

  it('widens as the frame loses width, up to a limit', () => {
    expect(widen(30, 1.2)).toBeGreaterThan(30);
    expect(widen(30, 0.9)).toBeGreaterThan(widen(30, 1.2));
    expect(widen(75, 0.81)).toBe(80);
    expect(widen(60, 0.4)).toBeGreaterThan(60);
    expect(widen(90, 0.3)).toBe(96);
  });
});

describe.each([
  ['landscape', LAPTOP],
  ['portrait', PHONE],
] as const)("the camera's path, %s", (shape, aspect) => {
  const path = laidOut(aspect);

  it('goes through every key about the hole', () => {
    for (const { scene, at } of TIMELINE) {
      for (const key of scene.camera[shape]) {
        if (key.about !== 'hole') continue;
        const { distance, height } = path.placeAt(at(key.k));
        expect(distance).toBeCloseTo(key.eye[0], 6);
        expect(height).toBeCloseTo(key.eye[1], 6);
      }
    }
  });

  it('never jumps: the camera moves ten times less in a tenth of the scroll', () => {
    const longest = (step: number) => {
      const at = new THREE.Vector3();
      const before = path.positionAt(0, new THREE.Vector3());
      let most = 0;
      for (let u = 0; u <= FILM_END; u += step) {
        most = Math.max(most, path.positionAt(u, at).distanceTo(before));
        before.copy(at);
      }
      return most;
    };
    expect(longest(1e-4)).toBeLessThan(longest(1e-3) / 9);
  });

  it('goes the short way round from one key to the next', () => {
    const keys = TIMELINE.flatMap(({ scene, at }) => scene.camera[shape].map(({ k }) => at(k)));
    const bearings = keys.map((u) => path.placeAt(u).bearing);
    for (const [i, bearing] of bearings.slice(1).entries()) {
      expect(Math.abs(bearing - bearings[i])).toBeLessThanOrEqual(Math.PI + 1e-6);
    }
  });

  it('is the same without a sway, whatever the pointer does', () => {
    const [still, swaying] = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];
    path.pose(still, 1.5);
    path.pose(swaying, 1.5, { time: 9, amount: 0, pointer: { x: 1, y: -1 } });
    expect(swaying.matrixWorld.equals(still.matrixWorld)).toBe(true);
    path.pose(swaying, 1.5, { time: 9, amount: 1, pointer: { x: 1, y: -1 } });
    expect(swaying.matrixWorld.equals(still.matrixWorld)).toBe(false);
  });
});

describe('the far side', () => {
  it('is seen from a place in front of the archive, from the first key to the last', () => {
    const path = laidOut(LAPTOP);
    const camera = new THREE.PerspectiveCamera();
    const { height, distance, camera: keys } = thisSite.hall;
    const { at } = timedAct('this-site');
    for (const { k, eye } of keys.landscape) {
      path.poseHall(camera, at(k));
      expect(camera.position.x).toBeCloseTo(-eye[0], 6);
      expect(camera.position.y).toBeCloseTo(height + eye[1], 6);
      expect(camera.position.z).toBeCloseTo(-distance - eye[2], 6);
    }
  });
});

describe('the grade', () => {
  const quiet = TIMELINE.find(({ scene }) => !scene.grade?.exposure);

  it('is normal in the middle of an act that says nothing', () => {
    expect(quiet).toBeDefined();
    if (quiet) expect(gradeAt('exposure', quiet.at(0.5))).toBeCloseTo(GRADE.exposure, 12);
  });

  it("goes through every act's own keys", () => {
    for (const { scene, at } of TIMELINE) {
      for (const [name, keys] of Object.entries(scene.grade ?? {})) {
        for (const [k, value] of keys) expect(gradeAt(name as keyof typeof GRADE, at(k))).toBeCloseTo(value, 6);
      }
    }
  });
});

it('tells a phone from a tablet held upright by its shape', () => {
  expect(isTall(PHONE)).toBe(true);
  expect(isTall(LAPTOP)).toBe(false);
});
