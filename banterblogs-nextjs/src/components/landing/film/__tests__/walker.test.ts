import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { packAssemblies, setDetail, unpackParts } from '../kit';
import { MACHINES } from '../machines';
import { rig as archiveRig } from '../machines/archive';
import { strollAt, type Aisle } from '../machines/archive/walker';
import { TITLE_AT } from '../materials/machineMaterials';
import { standInMaterials } from '../materials/standIns';
import { Glsl } from '../engine/__tests__/runGlsl';
import { run } from '../engine/__tests__/runLoop';
import { FILM_END } from '../engine/timeline';

// What lives in the archive while its reader stays: somebody walks over the
// plates, and the light on them wanders.

const FRAME = 1 / 60;
const METRES = 30;
/** metres in a second that nobody walks */
const RUNS = 1.5;
/** seconds: there, and back */
const ROUND = 80;
/** the moment of the still pictures */
const STILL = 12;
const FLOOR = 1;

setDetail(0.5);
const counts = { reports: REPORTS.COUNT, measurements: MEASUREMENTS.COUNT };
const packed = packAssemblies(MACHINES.archive.build({ detail: 0.5, counts }));

function archive(aisle?: Aisle) {
  const materials = standInMaterials();
  const place = vi.spyOn(materials, 'place');
  const rig = archiveRig(unpackParts(packed), materials, { counts, letters: null });
  if (aisle) rig.keepTo(aisle);
  const { person } = rig.plates;
  /** where they stand, in the archive */
  const standsAt = (time: number) => {
    rig.update(FLOOR, time);
    const walker = rig.root.getObjectByName('walker');
    if (!walker) throw new Error('nobody walks here');
    return new THREE.Vector3().setFromMatrixPosition(walker.matrix);
  };
  return { rig, person, place, standsAt };
}

describe('somebody on a stroll', () => {
  it('walks all the way there and back, and never jumps', () => {
    const [seen, faces] = [new Set<number>(), new Set<number>()];
    let before = strollAt(0, METRES);
    for (let time = FRAME; time < ROUND; time += FRAME) {
      const now = strollAt(time, METRES);
      expect(Math.abs(now.along - before.along) * METRES, `at ${time}`).toBeLessThan(RUNS * FRAME);
      expect(now.along).toBeGreaterThanOrEqual(0);
      expect(now.along).toBeLessThanOrEqual(1);
      seen.add(Math.round(now.along * 10));
      if (now.pace === 1) faces.add(Math.sign(now.along - before.along) * Math.sign(Math.cos(now.facing)));
      before = now;
    }
    expect(seen.size).toBe(11);
    // away from the viewer on the way out, towards them on the way back
    expect([...faces]).toEqual([1]);
  });

  it('puts one foot down as far on as the body has gone', () => {
    const [a, b] = [strollAt(STILL, METRES), strollAt(STILL + 1, METRES)];
    expect((b.step - a.step) / (2 * Math.PI)).toBeCloseTo(((b.along - a.along) * METRES) / 1.42);
  });
});

describe('the archive while its reader stays', () => {
  it('has them walk from row to row along the edge they are told, over plates that are there', () => {
    for (const aisle of [{ column: 7, side: -1 }, { column: 5, side: 1 }] as const) {
      const { person, standsAt, rig } = archive(aisle);
      const plates = new Set<number>();
      let before = standsAt(0);
      for (let time = 0.1; time < ROUND; time += 0.1) {
        const now = standsAt(time);
        // from one plate to the next as well
        expect(now.distanceTo(before), `at ${time.toFixed(1)}`).toBeLessThan(0.08);
        before = now;
        plates.add(person.plate);
        expect(Math.sign(person.body.min.x + person.body.max.x)).toBe(aisle.side);
        const shares = person.path.map((plate) => person.shareOn(plate, time));
        expect(Math.max(...shares)).toBeGreaterThanOrEqual(0.5);
        expect(person.shareOn(person.plate, time)).toBeGreaterThanOrEqual(0.5);
      }
      expect([...plates].sort((a, b) => a - b)).toEqual([...person.path].sort((a, b) => a - b));
      expect(plates.size).toBeGreaterThan(2);
      expect(plates.has(rig.plates.count)).toBe(false);
    }
  });

  it('has them on the nearest row in the still pictures, on their way', () => {
    const { person, standsAt } = archive();
    standsAt(STILL);
    expect(person.plate).toBe(person.path[0]);
    expect(strollAt(STILL, METRES).pace).toBe(1);
  });

  it('has them stand still as long as the sky does, in a picture that gives that its own clock', () => {
    const { rig } = archive();
    const { loop } = run({ still: true });
    loop.addMachine({ id: 'archive', rig });
    const poseAt = (time: number, skyTime: number) => {
      loop.probe(FILM_END, time, 0, skyTime);
      return [...(rig.root.getObjectByName('walker')?.matrix.elements ?? [])];
    };
    const still = poseAt(STILL, STILL);
    expect(still).toHaveLength(16);
    expect(poseAt(STILL + 4, STILL)).toEqual(still);
    const later = poseAt(STILL + 4, STILL + 4);
    expect(later).not.toEqual(still);
    // and without one they walk by the same seconds as all the rest
    rig.update(FLOOR, STILL + 4);
    expect([...(rig.root.getObjectByName('walker')?.matrix.elements ?? [])]).toEqual(later);
  });

  it('lets the light wander over the plates once they lie flat, from where the still pictures have it', () => {
    const { rig, place } = archive();
    const lightAt = (unrolled: number, time: number) => {
      rig.update(unrolled, time);
      const [bearing, , , nod = 0] = place.mock.calls.at(-1) ?? [];
      return [Number(bearing), nod];
    };
    const home = lightAt(FLOOR, STILL);
    expect(home[0]).toBeCloseTo(Math.PI);
    expect(home[1]).toBeCloseTo(0);
    expect(lightAt(0, STILL + 4)).toEqual(home);
    const far = [1, 2, 3, 4, 5].map((s) => Math.abs(lightAt(FLOOR, STILL + s)[0] - home[0]));
    expect(Math.max(...far)).toBeGreaterThan(0.1);
  });
});

describe('the title of a plate', () => {
  /** of letters so many pixels high, on a line that runs so many degrees askew, and that lean by so many of those */
  const shownAt = (high: number, askew: number, lean = 0) => {
    const turn = THREE.MathUtils.degToRad(askew);
    const w = 2;
    const along = [w * 0.2 * Math.cos(turn), w * 0.2 * Math.sin(turn), 0, w];
    const [x, y] = [lean * Math.cos(turn) + high * Math.sin(turn), lean * Math.sin(turn) - high * Math.cos(turn)];
    const down = [(w * x) / 450, (w * y) / 450, 0, w];
    return new Glsl(TITLE_AT).call('titleAt', [0, 0, 0, w], along, down, [450, 450]);
  };

  it('is there where its letters are high enough to be read, and left off where they would be a smear', () => {
    for (const askew of [0, 20, -35]) {
      expect(shownAt(8, askew)).toBeCloseTo(1);
      expect(shownAt(4, askew)).toBeCloseTo(0);
      // as high, but leaning over
      expect(shownAt(6, askew, 6)).toBeCloseTo(0);
    }
  });
});
