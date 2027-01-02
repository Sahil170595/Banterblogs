import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WINDOWS } from '../../../../../../scripts/film/windows.mjs';
import { actById } from '../../../acts';
import { STORY_ENDS } from '../../../rollCallStill';
import { gateway, thisSite } from '../../acts';
import { LINE_UP, LineUpOrbit } from '../lineUp';
import { CameraPath, forShape } from '../path';
import { timedAct } from '../timeline';

// What is made for which shape of frame, and the roll call on a phone: its
// words cover the lower half of the picture, so all of it is told above them.

const LAPTOP = 1.6;
const TABLETS = [820 / 1180, 768 / 1024];
const PHONES = [390 / 844, 360 / 800, 412 / 915, 430 / 932];

describe('a frame of any shape', () => {
  const made = { landscape: 'wide', portrait: 'narrow', tablet: 'between' };

  it('gets what was made for it, and a tablet what a phone gets where nothing was made for it', () => {
    expect(forShape(made, LAPTOP)).toBe('wide');
    for (const aspect of TABLETS) {
      expect(forShape(made, aspect)).toBe('between');
      expect(forShape({ ...made, tablet: undefined }, aspect)).toBe('narrow');
    }
    for (const aspect of PHONES) expect(forShape(made, aspect)).toBe('narrow');
  });

  it('has a set of its own for tablets where a phone is composed for its words', () => {
    for (const { tablet, portrait } of [gateway.camera, gateway.lineUp.stand, gateway.labels.place, thisSite.hall.camera]) {
      expect(tablet).toBeDefined();
      expect(tablet).not.toEqual(portrait);
    }
  });
});

describe('the roll call in its still', () => {
  const { width, height } = WINDOWS.portrait;
  const { rest } = actById('gateway');
  const path = new CameraPath();
  path.layout(width / height);
  const orbit = new LineUpOrbit();
  orbit.layout(width / height, path);
  const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
  path.pose(camera, rest);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  /** as shares of the picture, from its top left */
  const seenAt = (point: THREE.Vector3) => {
    const { x, y } = point.clone().project(camera);
    return { x: (x + 1) / 2, y: (1 - y) / 2 };
  };
  const machines = LINE_UP.map((id) => {
    const at = new THREE.Vector3();
    if (!orbit.standingAt(id, rest, at)) throw new Error(`${id} is not there`);
    return [id, seenAt(at)] as const;
  });
  const hole = seenAt(new THREE.Vector3());

  it('has the core and all nine above the words, and clear of the top edge', () => {
    const [TOP, WORDS] = [0.05, (STORY_ENDS * width) / height];
    for (const [id, { y }] of [...machines, ['the core', hole] as const]) {
      expect(y, id).toBeGreaterThan(TOP);
      expect(y, id).toBeLessThan(WORDS);
    }
  });

  it('has all of them in the part every phone shows: a longer one cuts the sides', () => {
    const shown = Math.min(...PHONES) / (width / height);
    // half of the narrowest of them
    const HALF_A_MACHINE = 0.03;
    for (const [id, { x }] of machines) expect(Math.abs(x - 0.5), id).toBeLessThan(shown / 2 - HALF_A_MACHINE);
  });

  it('is seen from one place from its first call to its last: the clip dissolves from the one to the other', () => {
    const { at } = timedAct('gateway');
    const { console: first, core: last } = gateway.lineUp.calls.steps;
    const from = path.positionAt(at(first[0]), new THREE.Vector3());
    for (const k of [first[1], last[0], last[1]]) expect(path.positionAt(at(k), new THREE.Vector3()).distanceTo(from)).toBeLessThan(1e-6);
  });

  it('leads no name off the near side: a tall monitor has the film in this shape, with a name on each', () => {
    // about a sixth of the picture's width is what the longest name and its line take
    const A_NAME = 0.17;
    for (const [id, { x }] of machines) {
      const across = Math.cos((gateway.labels.place.portrait[id].way * Math.PI) / 180);
      const beside = Math.abs(across) > 0.35;
      if (beside) expect(x + Math.sign(across) * A_NAME, id).toBeGreaterThan(A_NAME);
      if (beside) expect(x + Math.sign(across) * A_NAME, id).toBeLessThan(1 - A_NAME);
    }
  });

  it('has the three that call down one side, and what they call under the core', () => {
    const at = Object.fromEntries(machines);
    for (const id of ['jarvis-console', 'chimeradroid', 'echo'] as const) expect(at[id].x, id).toBeLessThan(at.banterpacks.x - 0.3);
    expect(at['jarvis-console'].y).toBeLessThan(at.chimeradroid.y);
    expect(at.chimeradroid.y).toBeLessThan(at.echo.y);
    expect(at.banterpacks.y).toBeGreaterThan(hole.y + 0.1);
  });
});
