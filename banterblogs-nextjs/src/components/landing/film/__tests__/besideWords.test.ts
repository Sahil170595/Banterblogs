import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { SystemId } from '@/lib/ecosystem';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { actById } from '../../acts';
import { captionAt } from '../../filmPath';
import { LANDING_STYLESHEET } from '../../landingStylesheet';
import { SCENES } from '../acts';
import { fitsBeside, wordsBeside } from '../engine/beside';
import { fitFor } from '../engine/fit';
import { placeOf } from '../engine/light';
import { AS_COMPOSED, CameraPath } from '../engine/path';
import { timedAct } from '../engine/timeline';
import { packAssemblies, setDetail, unpackParts, type Rig } from '../kit';
import { isInstanced, isMesh } from '../kit/flags';
import { MACHINES } from '../machines';
import { standInMaterials } from '../materials/standIns';
import { BlankCanvas } from './blankCanvas';

// The machines as they are modelled, in the windows where the page's words take
// a larger share of the picture than in the one it was composed in.

type Window = readonly [width: number, height: number];
const SMALL: readonly Window[] = [
  [1024, 768],
  [1024, 700],
  [1100, 800],
  [1180, 820],
];
const LARGE: readonly Window[] = [
  [1440, 900],
  [1536, 730],
  [1920, 1080],
  [2560, 1080],
  [3440, 1440],
];
/** what the still held level is a picture of: every window is shown that one, and the film is laid over it (engine/overStill.ts) */
const STILL: Window = [1440, 844];
const UPRIGHT: readonly Window[] = [
  [390, 844],
  [820, 1180],
];
/** Shares of the window's height between which a name and the lines under it stand, in all of these. */
const WORDS = [0.6, 0.94];
/** the same for the name alone */
const NAME = [0.6, 0.7];
/** px: the numbers of the layout are as exact as this */
const EXACT = 6;

/** px, as Chromium sets them: where the name of Project Wyvern ends and between which heights it stands, and where the link under it does. */
const SET: readonly [window: Window, name: readonly [end: number, top: number, bottom: number], link: number][] = [
  [[1024, 768], [360, 491, 543], 701],
  [[1280, 720], [391, 463, 519], 677],
  [[1366, 768], [417, 484, 544], 701],
  [[1440, 900], [441, 613, 677], 833],
  [[1536, 864], [471, 573, 641], 797],
  [[1920, 1080], [504, 784, 856], 1013],
];
/** px: where the widest line between those two ends, in every window */
const LINES_END = 304;
/** px that a name is wide in those windows */
const NAMES: Partial<Record<SystemId, readonly number[]>> = {
  'project-wyvern': [328, 359, 385, 409, 439, 472],
  banterhearts: [272, 297, 320, 339, 365, 393],
};
/** px: a name is as wide as that */
const CLOSE = 2;
/** moments at which the words of Project Wyvern are there */
const WHILE_READ = [8.2, 8.25, 8.3, 8.4, 8.52, 8.6, 8.65, 8.7];

const FITTED = SCENES.filter(({ beside }) => beside).map(({ id }) => id as SystemId);
const counts = { reports: REPORTS.COUNT, measurements: MEASUREMENTS.COUNT };
const rigs = new Map<SystemId, Rig>();
/** Puts a machine where it is at this moment of the film. */
function standsAt(id: SystemId, u: number): Rig {
  const rig = rigs.get(id);
  if (!rig) throw new Error(`no machine ${id}`);
  const act = timedAct(id);
  const [starts, ends] = act.scene.machine?.action ?? [0, 1];
  rig.update(THREE.MathUtils.clamp((u - act.at(starts)) / ((ends - starts) * act.length), 0, 1), 12);
  rig.root.updateMatrixWorld(true);
  return rig;
}
beforeAll(() => {
  vi.stubGlobal('OffscreenCanvas', BlankCanvas);
  setDetail(0.5);
  for (const id of FITTED) {
    const parts = unpackParts(packAssemblies(MACHINES[id].build({ detail: 0.5, counts })));
    const rig = MACHINES[id].rig(parts, standInMaterials(), { counts, letters: null });
    rig.root.applyMatrix4(placeOf(timedAct(id)).frame);
    rigs.set(id, rig);
  }
});

function cameraIn([width, height]: Window, u: number, isFitted = true): THREE.PerspectiveCamera {
  const [path, camera] = [new CameraPath(), new THREE.PerspectiveCamera()];
  path.layout(width / height, fitFor({ width, height }), isFitted ? fitsBeside({ width, height }) : undefined);
  path.pose(camera, u);
  return camera;
}

/** How far a machine reaches to the left and the right in a window at the rest of its act, in px, between two shares of its height. */
function reach(id: SystemId, window: Window, rows: readonly number[], isFitted = true): [left: number, right: number] {
  return spread(standsAt(id, actById(id).rest).root, cameraIn(window, actById(id).rest, isFitted), window, rows);
}
function spread(part: THREE.Object3D, camera: THREE.Camera, [width]: Window, [top, bottom]: readonly number[]): [left: number, right: number] {
  let [left, right] = [Infinity, -Infinity];
  const [point, matrix] = [new THREE.Vector3(), new THREE.Matrix4()];
  part.traverseVisible((object) => {
    if (!isMesh(object)) return;
    const { position } = object.geometry.attributes;
    for (let copy = 0; copy < (isInstanced(object) ? object.count : 1); copy++) {
      if (isInstanced(object)) object.getMatrixAt(copy, matrix);
      else matrix.identity();
      matrix.premultiply(object.matrixWorld);
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(matrix).project(camera);
        const down = (1 - point.y) / 2;
        if (point.z > 1 || down < top || down > bottom) continue;
        const x = ((point.x + 1) / 2) * width;
        [left, right] = [Math.min(left, x), Math.max(right, x)];
      }
    }
  });
  return [left, right];
}

describe('a machine beside its words', () => {
  it.each(SMALL)('leaves them their room in a window of %i x %i', (width, height) => {
    const window: Window = [width, height];
    const before = (id: SystemId) => width - wordsBeside(id, { width, height }) + EXACT;
    expect(reach('echo', window, WORDS)[1], 'the dish in front').toBeLessThan(before('echo'));
    expect(reach('banterhearts', window, WORDS)[1], 'the cage and its pins').toBeLessThan(before('banterhearts'));
    expect(reach('project-wyvern', window, NAME)[0], 'the pad').toBeGreaterThan(wordsBeside('project-wyvern', { width, height }) - EXACT);
  });

  it('would stand behind them in the smallest of these, were it not moved', () => {
    const [width, height] = SMALL[0];
    const before = (id: SystemId) => width - wordsBeside(id, { width, height });
    expect(reach('echo', SMALL[0], WORDS, false)[1]).toBeGreaterThan(before('echo'));
    expect(reach('banterhearts', SMALL[0], NAME, false)[1]).toBeGreaterThan(before('banterhearts'));
    expect(reach('project-wyvern', SMALL[0], NAME, false)[0]).toBeLessThan(wordsBeside('project-wyvern', { width, height }));
  });

  it('stays in the picture on its other side', () => {
    for (const window of SMALL) expect(reach('echo', window, [0, 1])[0], `${window}`).toBeGreaterThan(0);
  });

  it('is where it was composed in a window with room for both, in the one of the still, and in one held upright', () => {
    for (const [width, height] of [...LARGE, STILL, ...UPRIGHT])
      for (const id of FITTED) {
        const fit = fitsBeside({ width, height }).get(id) ?? AS_COMPOSED;
        // the widest of them gives way a little in the first
        if (id === 'project-wyvern' && width === LARGE[0][0] && height === LARGE[0][1]) expect(fit.scale).toBeGreaterThan(0.95);
        else expect(fit, `${id} in ${width} x ${height}`).toEqual(AS_COMPOSED);
      }
  });

  it('leaves the lens alone in every act that asks for nothing, the first screen above all', () => {
    for (const u of [0, 0.5, 1.4, 3.72, 4.7, 5.52, 7.56, 9.8]) {
      const [fitted, plain] = [cameraIn(SMALL[0], u), cameraIn(SMALL[0], u, false)];
      expect(fitted.matrixWorld.elements, `at ${u}`).toEqual(plain.matrixWorld.elements);
      expect(fitted.fov).toBe(plain.fov);
    }
  });
});

describe('the words of Banterhearts', () => {
  /** What reaches furthest of the machine there. The floor is all it has of deck, the railing all the steel of its fine parts (machines/banterhearts/frame.ts). */
  const walkwayOf = ({ root, fine }: Rig) =>
    [root.getObjectByName('deck'), fine[0].getObjectByName('steel')].map((part) => {
      if (!part) throw new Error('the walkway has lost its floor or its railing');
      return part;
    });

  it('are up only once its walkway is out from behind them', () => {
    const [window, { from, caption }] = [LARGE[0], actById('banterhearts')];
    const [width, height] = window;
    const words = width - wordsBeside('banterhearts', { width, height });
    /** px from the left to where it ends, between the heights that the words have */
    const endsAt = (u: number) => Math.max(...walkwayOf(standsAt('banterhearts', u)).map((part) => spread(part, cameraIn(window, u), window, WORDS)[1]));
    expect(endsAt(from), 'the walkway as the act begins, behind them').toBeGreaterThan(words);
    expect(endsAt(caption[0]), 'the walkway once they are up').toBeLessThan(words);
  });
});

describe('the name among the words', () => {
  it('is as wide as the page sets it, in the type that the window gives it', () => {
    // as in engine/beside.ts
    expect(LANDING_STYLESHEET).toContain('--type-display-72: min(clamp(3.25rem, 4.4vw, 4.5rem), 13svh)');
    for (const [id, widths] of Object.entries(NAMES) as [SystemId, readonly number[]][])
      SET.forEach(([[width, height]], i) => {
        const words = wordsBeside(id, { width, height }) - (actById(id).captionSide === 'right' ? 88 : 32);
        // the lines under it may be wider
        const widest = Math.max(widths[i], SCENES.find((scene) => scene.id === id)?.beside?.words ?? 0);
        expect(Math.abs(words - widest), `${id} in ${width} x ${height}`).toBeLessThan(CLOSE);
      });
  });

  it.each(SET)('of Project Wyvern is clear of the pad as long as it is there, in %j, and the craft whole beside it', (window, [end, top, bottom], link) => {
    const [width, height] = window;
    for (const u of WHILE_READ) {
      const { root } = standsAt('project-wyvern', u);
      // the only one of its parts that is made of parts
      const craft = root.children.find((part) => part.children.some(({ children }) => children.length));
      if (!craft) throw new Error('there is no craft');
      const camera = cameraIn(window, u);
      const { shift } = captionAt(actById('project-wyvern'), u);
      const leftOf = (from: number, to: number) => spread(root, camera, window, [from / height + shift, to / height + shift])[0];
      expect(leftOf(top, bottom), `the name at ${u}`).toBeGreaterThan(end);
      expect(leftOf(bottom, link), `the lines under it at ${u}`).toBeGreaterThan(LINES_END);
      const [left, right] = spread(craft, camera, window, [-Infinity, Infinity]);
      expect(left, `the rotors at ${u}`).toBeGreaterThan(0);
      expect(right, `the rotors at ${u}`).toBeLessThan(width);
    }
  });
});
