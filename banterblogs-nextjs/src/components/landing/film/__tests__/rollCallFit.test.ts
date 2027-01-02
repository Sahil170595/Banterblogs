import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CORE_ID, type SystemId } from '@/lib/ecosystem';
import { actById } from '../../acts';
import { CLEAR, HEADER, ROLE_BELOW, roomIn } from '../../rollCallRoom';
import { gateway } from '../acts';
import { fitFor } from '../engine/fit';
import { labelsAt } from '../engine/labels';
import { LINE_UP } from '../engine/lineUp';
import { AS_COMPOSED, COMPOSED_FOR, type Fit } from '../engine/path';
import { timedAct } from '../engine/timeline';
import type { Rig } from '../kit';
import { eachPoint, filmOf, standInRigs } from './standInRigs';

// The roll call in every wide window: the machines as they are modelled, where they
// are in the picture, against what the page lays over it.

/** `queried`: the width its media queries go by, where a scrollbar makes that another */
type Window = readonly [width: number, height: number, queried?: number];
const WINDOWS: readonly Window[] = [
  [760, 720, 768],
  [768, 520],
  [820, 700],
  [800, 810],
  [900, 1000],
  [1020, 768, 1028],
  [1024, 700],
  [1024, 768],
  [1100, 800],
  [1120, 700],
  [1180, 820],
  [1276, 720, 1284],
  [1280, 720],
  [1280, 960],
  [1366, 768],
  [1440, 900],
  [1536, 730],
  [1659, 700],
  [1920, 540],
  [1920, 1080],
  [2560, 1080],
  [3440, 1440],
  [5120, 1440],
];
const UPRIGHT = [[390, 844], [360, 740], [820, 1180], [768, 1024]] as const;
/** who neither calls nor is called: on an upright screen they are the smaller ones */
const BEHIND: readonly SystemId[] = ['chimera-multi-agent', 'banterhearts', 'project-wyvern', 'this-site', 'chimeraforge'];
/** px: the mark and the menu button of the header end above this */
const IN_HEADER = 56;
const longest = (box: THREE.Box2) => Math.max(...box.getSize(new THREE.Vector2()));
const pageOf = ([width, height, queried]: Window) => ({ width, height, queried });
/** px: nothing is nearer than this to a side of the window */
const FREE = 9;
/** px: the numbers of the layout are as exact as this */
const EXACT = 4;
/** of the composed picture's height: how well its data has to say how far the machines reach */
const TRUE = 0.006;
/** of the machines' world: one that stands so much further from the lens than another is behind it, and not beside it */
const CLEARLY = 8;
/** The gas is all inside so many radii of the black disc. */
const GAS = 2;
const COMPOSED: Window = [1440, 900];
/** moments looked at in a flight */
const STEPS = 12;

const act = timedAct('gateway');
const { rest } = actById('gateway');
/** the names are here, the sentence is told, the last moment before they leave */
const MOMENTS = [act.at(gateway.labels.at[1]), rest, act.at(gateway.lineUp.leave[0])];

let rigs = new Map<SystemId, Rig>();
beforeAll(() => {
  rigs = standInRigs();
});

const filmIn = (window: Window, fit = fitFor(pageOf(window))) => filmOf(rigs, window, fit);

/** The picture at u in a window, in px: the outline of each machine, how far down they reach over the words, the names' places and the hole. */
function picture(window: Window, u: number, fit?: Fit) {
  const [width, height] = window;
  const { camera, toCore, disc } = filmIn(window, fit)(u);
  const { words } = roomIn(pageOf(window));
  let overWords = 0;
  const outlines = Object.fromEntries(
    [...rigs].map(([id, rig]) => {
      const [box, place] = [new THREE.Box2(), new THREE.Vector2()];
      eachPoint(rig.root, (point) => {
        const seen = point.project(camera);
        const [x, y] = [((seen.x + 1) / 2) * width, ((1 - seen.y) / 2) * height];
        box.expandByPoint(place.set(x, y));
        // the gateway stands beside them
        if (id !== 'banterpacks' && x > words.left - CLEAR) overWords = Math.max(overWords, y);
      });
      return [id, box];
    }),
  ) as Record<SystemId, THREE.Box2>;
  const labels = labelsAt(u, rigs, camera, width / height, toCore);
  const nameOf = (id: SystemId | typeof CORE_ID) => {
    const label = labels.find((one) => one.id === id);
    if (!label) throw new Error(`${id} has no name at ${u}`);
    return new THREE.Vector2(label.x * width, label.y * height);
  };
  const inPx = (place: THREE.Vector3) => {
    const { x, y } = place.project(camera);
    return new THREE.Vector2(((x + 1) / 2) * width, ((1 - y) / 2) * height);
  };
  const far = Object.fromEntries([...rigs].map(([id, { root }]) => [id, root.position.distanceTo(camera.position)])) as Record<SystemId, number>;
  return {
    outlines,
    overWords,
    nameOf,
    far,
    /** where the hole is, the radius of its black disc, and the middle of the ring that the machines stand on */
    hole: inPx(camera.position.clone().add(toCore)),
    disc: ((Math.tan(disc) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * height) / 2,
    ring: inPx(new THREE.Vector3()),
  };
}

describe('the picture as it was composed', () => {
  it('reaches as far as its data says, at the most while it stands', () => {
    const [width, height] = COMPOSED;
    expect(width / height).toBe(COMPOSED_FOR);
    const pictures = MOMENTS.map((u) => picture(COMPOSED, u, AS_COMPOSED));
    const all = pictures.map(({ outlines }) => outlines);
    const most = (of: (outlines: Record<SystemId, THREE.Box2>) => number) => Math.max(...all.map(of));
    const [across, down] = [(px: number) => (px - width / 2) / height, (px: number) => px / height - 1 / 2];
    const { left, right, top, bottom, overWords, besideWords, name } = gateway.lineUp.outline;
    const near = (value: number, data: number, what: string) => expect(Math.abs(value - data), `${what}: ${value.toFixed(3)}`).toBeLessThan(TRUE);
    near(across(-most((boxes) => -Math.min(...LINE_UP.map((id) => boxes[id].min.x)))), left, 'left');
    near(across(most((boxes) => Math.max(...LINE_UP.map((id) => boxes[id].max.x)))), right, 'right');
    near(down(most((boxes) => Math.max(...LINE_UP.map((id) => boxes[id].max.y)))), bottom, 'bottom');
    near(down(-most((boxes) => -Math.min(...LINE_UP.map((id) => boxes[id].min.y)))), top, 'top');
    near(across(most((boxes) => boxes.banterpacks.max.x)), besideWords, 'beside the words');
    near(down(most((boxes) => boxes.chimeraforge.max.y)), overWords, 'over the words');
    // the lens still moves a little while they stand: a name is nearest to the words when it comes
    const { x, y } = picture(COMPOSED, act.at(gateway.labels.at[0]) + 1e-3, AS_COMPOSED).nameOf('banterpacks');
    near(across(x), name[0], 'right of the name');
    near(down(y), name[1], 'under the name');
  });

  it('stands on one tilted ring about the hole: what is clearly nearer is lower and larger', () => {
    const { outlines, far } = picture(COMPOSED, rest, AS_COMPOSED);
    const middle = (id: SystemId) => outlines[id].getCenter(new THREE.Vector2()).y;
    for (const near of LINE_UP) {
      for (const distant of LINE_UP) {
        if (far[distant] - far[near] > CLEARLY) expect(middle(near), `${near} before ${distant}`).toBeGreaterThan(middle(distant));
      }
    }
  });

  it('has the hole and its gas larger than every machine but the gateway, and a phone smaller than a tower', () => {
    const { outlines, disc } = picture(COMPOSED, rest, AS_COMPOSED);
    const sizeOf = (id: SystemId) => outlines[id].getSize(new THREE.Vector2());
    for (const id of LINE_UP) {
      const { x, y } = sizeOf(id);
      if (id !== 'banterpacks') expect(Math.max(x, y), id).toBeLessThan(2 * GAS * disc);
      if (id !== 'banterpacks') expect(x * y, id).toBeLessThan(sizeOf('banterpacks').x * sizeOf('banterpacks').y);
    }
    // the ones behind it are smaller than the black disc alone
    for (const id of ['chimera-multi-agent', 'jarvis-console', 'this-site'] as const) expect(sizeOf(id).x, id).toBeLessThan(2 * disc);
    expect(sizeOf('chimeradroid').y).toBeLessThan(sizeOf('this-site').y);
    expect(sizeOf('chimeradroid').y).toBeLessThan(sizeOf('echo').y / 2);
  });

  it('is what a window with room for everything shows, and what a frame held upright has its own of', () => {
    for (const [width, height] of [[1920, 1080], [2560, 1080], [3440, 1440], [1440, 844]]) expect(fitFor({ width, height })).toEqual(AS_COMPOSED);
    for (const [width, height] of [[820, 1180], [390, 844]]) expect(fitFor({ width, height })).toBe(AS_COMPOSED);
    const { scale, x, y } = fitFor({ width: 1440, height: 900 });
    expect(scale).toBeGreaterThan(0.99);
    expect(Math.hypot(x, y)).toBeLessThan(0.005);
  });
});

describe.each(WINDOWS.map((window) => [`${window[0]} x ${window[1]}`, window] as const))('the roll call at %s', (_size, window) => {
  const [width, height] = window;
  const { words, rail, name } = roomIn(pageOf(window));
  const { scale } = fitFor(pageOf(window));
  let pictures: ReturnType<typeof picture>[] = [];
  beforeAll(() => {
    pictures = MOMENTS.map((u) => picture(window, u));
  });

  it('has every machine whole, clear of the sides, the header, the rail and the words', () => {
    for (const { outlines, overWords } of pictures) {
      for (const id of LINE_UP) {
        const { min, max } = outlines[id];
        expect(min.x, id).toBeGreaterThan(FREE);
        expect(max.x, id).toBeLessThan(width - Math.max(rail - EXACT, FREE));
        expect(min.y, id).toBeGreaterThan(HEADER - EXACT);
        expect(max.y, id).toBeLessThan(height - FREE);
      }
      expect(overWords).toBeLessThan(words.top - CLEAR + EXACT);
      // the gateway goes down beside them, and never behind their first letters
      expect(outlines.banterpacks.max.x).toBeLessThan(words.left - CLEAR + EXACT);
    }
  });

  it("has the gateway's name clear of the words: beside them or over them", () => {
    // while it comes up it is still on its way, and has only not to touch them
    const comes = picture(window, act.at(gateway.labels.at[0]) + 1e-3);
    for (const { nameOf } of [comes, ...pictures]) {
      const { x, y } = nameOf('banterpacks');
      const clear = nameOf === comes.nameOf ? 0 : CLEAR - EXACT;
      const isBeside = x + name.right < words.left - clear;
      const isOver = y + ROLE_BELOW < words.top - clear;
      expect(isBeside || isOver, `${x}, ${y}`).toBe(true);
    }
  });

  it('has the hole where it was composed among the machines, with its name as near to it', () => {
    const between = ({ outlines, hole, nameOf }: ReturnType<typeof picture>, size: number) => {
      const middle = (id: SystemId) => outlines[id].getCenter(new THREE.Vector2());
      return [middle('banterpacks').sub(hole), middle('chimera-multi-agent').sub(hole), middle('jarvis-console').sub(hole), nameOf(CORE_ID).sub(hole)].map((way) => way.divideScalar(size));
    };
    const here = between(pictures[1], scale * height);
    const composed = between(picture(COMPOSED, rest, AS_COMPOSED), COMPOSED[1]);
    here.forEach((way, i) => expect(way.distanceTo(composed[i]), `${i}`).toBeLessThan(0.02));
  });

  // the light of the hole falls from the middle of the ring
  it('has the hole in the middle of the ring', () => {
    for (const { hole, ring } of pictures) expect(hole.distanceTo(ring)).toBeLessThan(EXACT);
  });
});

// nothing is fitted there: each has a picture of its own
describe.each(UPRIGHT)('the roll call on an upright screen of %i x %i', (width, height) => {
  let pictures: ReturnType<typeof picture>[] = [];
  beforeAll(() => {
    pictures = MOMENTS.map((u) => picture([width, height], u));
  });

  it('has the hole in the middle of the ring, and larger than every machine but the gateway and the callers', () => {
    for (const { hole, ring, disc, outlines } of pictures) {
      expect(hole.distanceTo(ring)).toBeLessThan(EXACT);
      for (const id of BEHIND) expect(longest(outlines[id]), id).toBeLessThan(2 * GAS * disc);
    }
  });

  it('has every machine whole, clear of the sides and of what stands in the header', () => {
    for (const { outlines } of pictures) {
      for (const id of LINE_UP) {
        expect(outlines[id].min.x, id).toBeGreaterThan(0);
        expect(outlines[id].max.x, id).toBeLessThan(width);
        expect(outlines[id].min.y, id).toBeGreaterThan(IN_HEADER);
      }
    }
  });
});

describe.each([[768, 720], [1024, 768], [2560, 1080], [1920, 540], [5120, 1440], ...UPRIGHT] as const)('the flights past the machines at %i x %i', (width, height) => {
  it.each([
    ['draws back from the hole', gateway.lineUp.gather],
    ['flies on at it', gateway.lineUp.leave],
  ] as const)('have nothing before the hole while the lens %s', (_way, [from, to]) => {
    const at = filmIn([width, height]);
    const way = new THREE.Vector3();
    for (let step = 1; step < STEPS; step++) {
      const u = act.at(from + ((to - from) * step) / STEPS);
      const { camera, toCore, disc } = at(u);
      const [ahead, inDisc] = [toCore.clone(), Math.cos(disc)];
      for (const [id, rig] of rigs) {
        let nearest = -1;
        eachPoint(rig.root, (point) => {
          nearest = Math.max(nearest, way.copy(point).sub(camera.position).normalize().dot(ahead));
        });
        expect(nearest, `${id} at ${u}`).toBeLessThan(inDisc);
      }
    }
  });
});
