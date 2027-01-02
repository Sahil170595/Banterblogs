import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { actById, type ActId } from '../../../acts';
import { ActLights, placeOf } from '../light';
import { gradeAt } from '../look';
import { actAt, timedAct } from '../timeline';

const rest = (id: ActId) => actById(id).rest;
/** a machine leans a little after its orbit, and its light does not */
const TRUE = 0.01;
/** the caption of an act, in small steps */
const told = (id: ActId) => {
  const [from, to] = actById(id).caption;
  return Array.from({ length: 11 }, (_, i) => from + ((to - from) * i) / 10);
};

describe('the galaxy behind the machines', () => {
  it('is as bright as it is on the first screen, in the dives, over the roll call and over the archive', () => {
    for (const u of [0, 0.9, rest('banterpacks'), rest('banterhearts'), rest('jarvis-console'), 8.95, 9.2, rest('chimera'), 10.4, rest('gateway'), 12, rest('this-site')])
      expect(gradeAt('sky', u), `at ${u}`).toBeCloseTo(1, 2);
  });

  it('stands back while the words of Echo and the phone are read, or both are lost in its clouds', () => {
    for (const id of ['echo', 'chimeradroid'] as const) for (const u of told(id)) expect(gradeAt('sky', u), `at ${u}`).toBeLessThan(0.3);
  });

  it('gets darker and brighter again too slowly to be seen doing it', () => {
    const STEP = 0.01;
    // a wheel notch is about a tenth of a screen
    const MOST = 0.03;
    for (let u = 5; u < 9; u += STEP) expect(Math.abs(gradeAt('sky', u + STEP) - gradeAt('sky', u)), `at ${u.toFixed(2)}`).toBeLessThan(MOST);
  });
});

describe('the light that draws the edges', () => {
  /** where it comes from, in the frame of the act's machine */
  const rimOf = (id: ActId) => {
    const act = actAt(rest(id));
    const { rim } = new ActLights().at(rest(id), act, { bearing: 0, aim: new THREE.Vector3(), risen: () => 1 });
    return rim.clone().transformDirection(placeOf(act).frame.clone().invert());
  };

  it('comes from where the act wants it, and else from the right and behind', () => {
    const usual = rimOf('banterhearts');
    expect(usual.x).toBeGreaterThan(0.5);
    expect(rimOf('echo').distanceTo(usual)).toBeLessThan(TRUE);
    const { rim } = timedAct('chimeradroid').scene.light;
    if (!rim) throw new Error('the phone has the usual one');
    expect(rimOf('chimeradroid').distanceTo(new THREE.Vector3(...rim).normalize())).toBeLessThan(TRUE);
    expect(rimOf('chimeradroid').x).toBeLessThan(-0.5);
  });
});
