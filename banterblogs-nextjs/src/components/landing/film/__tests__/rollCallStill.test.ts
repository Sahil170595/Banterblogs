import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { WINDOWS } from '../../../../../scripts/film/windows.mjs';
import { CORE_ID, type SystemId } from '@/lib/ecosystem';
import { actById } from '../../acts';
import { ROLL_ROLES } from '../../rollCallCopy';
import { STILL_NAMES, STILL_WINDOW, STORY_ENDS } from '../../rollCallStill';
import { labelsAt } from '../engine/labels';
import { LensFlight } from '../engine/lensFlight';
import { LINE_UP, LineUpOrbit } from '../engine/lineUp';
import { CameraPath } from '../engine/path';
import { timedAct } from '../engine/timeline';
import type { FilmLabel } from '../types';
import { standInRigs } from './standInRigs';

// The names that the page writes over the roll call's upright still, against the
// film that the still is a picture of.

const { width, height } = WINDOWS.portrait;
const aspect = width / height;
/** of the picture: the numbers on the page are as exact as this, half a px on a phone */
const TRUE = 0.0015;

let labels: FilmLabel[] = [];
beforeAll(() => {
  const [path, lineUp, flight, camera] = [new CameraPath(), new LineUpOrbit(), new LensFlight(), new THREE.PerspectiveCamera()];
  path.layout(aspect);
  lineUp.layout(aspect, path);
  flight.layout(aspect, path, timedAct('this-site').at(0));
  const { rest } = actById('gateway');
  path.pose(camera, rest);
  const toCore = flight.coreFor(rest, camera).clone();
  lineUp.fly(camera, toCore, rest);
  const rigs = standInRigs();
  for (const id of LINE_UP) {
    const rig = rigs.get(id);
    const stands = rig && lineUp.standingAt(id, rest, rig.root.position);
    if (stands) rig.root.scale.setScalar(stands.scale);
  }
  labels = labelsAt(rest, rigs, camera, aspect, toCore);
});
const labelOf = (id: string) => {
  const label = labels.find((one) => one.id === id);
  if (!label) throw new Error(`the film has no name for ${id}`);
  return label;
};

describe('the names over the upright still', () => {
  it('are the core and those who take part in the story, each where the film has it', () => {
    expect(STILL_WINDOW).toEqual({ width, height });
    expect(new Set(STILL_NAMES.map(({ id }) => id))).toEqual(new Set([CORE_ID, ...Object.keys(ROLL_ROLES)]));
    for (const { id, x, y } of STILL_NAMES) {
      const label = labelOf(id);
      expect(Math.abs(x - label.x), `${id}: x ${label.x.toFixed(4)}`).toBeLessThan(TRUE);
      expect(Math.abs(y - label.y), `${id}: y ${label.y.toFixed(4)}`).toBeLessThan(TRUE);
    }
  });

  it('stand on the side that the film has them on', () => {
    for (const { id, side } of STILL_NAMES) {
      const { lead } = labelOf(id);
      if (side === 'round') expect(lead, id).toBeUndefined();
      else if (side === 'beside') expect(lead?.[0], id).toBeGreaterThan(0.35);
      else expect((lead?.[1] ?? 0) * (side === 'under' ? 1 : -1), id).toBeGreaterThan(0.9);
    }
  });

  it('are all over the words, with the machines of the story near and the others far', () => {
    const story = STILL_NAMES.flatMap(({ id }) => (id === CORE_ID ? [] : [id as SystemId]));
    const sizeOf = (id: string) => labelOf(id).machine?.reach ?? 0;
    for (const id of LINE_UP.filter((one) => !story.includes(one))) {
      for (const told of story) expect(sizeOf(told), `${told} and ${id}`).toBeGreaterThan(1.3 * sizeOf(id));
    }
    /** px under a place: the gap, and two lines */
    const A_NAME = 12 + 42;
    for (const { id, y } of STILL_NAMES) expect(y * height + A_NAME, id).toBeLessThan(STORY_ENDS * width);
  });
});
