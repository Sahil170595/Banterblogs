import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ACTS, actById, type ActId } from '../../../acts';
import media from '../../../media.manifest.json';
import { thisSite } from '../../acts';
import type { FilmBox } from '../../types';
import { fitsBeside } from '../beside';
import { fitFor } from '../fit';
import { LensFlight } from '../lensFlight';
import { gradeAt } from '../look';
import { layOverStill } from '../overStill';
import { CameraPath, COMPOSED_FOR, isTall, type Fit, type Fits } from '../path';
import { timedAct } from '../timeline';
import { WideSky } from '../wideSky';

const CUT = timedAct('this-site').at(thisSite.hall.cut);
const largest = (files: { width: number; height: number }[]) => files[files.length - 1];
const shapeOf = ({ width, height }: { width: number; height: number }) => width / height;
const { stills: open } = media.acts.open;
const LANDSCAPE = shapeOf(largest(open.landscape.avif));
const PORTRAIT = shapeOf(largest(open.portrait.avif));

/** The still as the page lays it: as large as it takes to fill the view and pushed in a little; an upright one from the top. */
function cover(width: number, height: number, push = 1.018): FilmBox {
  const upright = width / height <= 0.8;
  const shape = upright ? PORTRAIT : LANDSCAPE;
  const h = Math.max(height, width / shape) * push;
  const w = h * shape;
  return { x: (width - w) / 2, y: upright ? (height * (1 - push)) / 2 : (height - h) / 2, width: w, height: h };
}

interface Shot {
  camera: THREE.PerspectiveCamera;
  /** turns a way in the galaxy into one in the world of the machines */
  sky: THREE.Matrix3;
}

/** What is seen at u in a frame of this shape. A still is taken with nothing fitted into it. */
function shot(aspect: number, u: number, fit?: Fit, besides?: Fits): Shot {
  const [path, flight, wideSky, camera] = [new CameraPath(), new LensFlight(), new WideSky(), new THREE.PerspectiveCamera()];
  path.layout(aspect, fit, besides);
  flight.layout(aspect, path, CUT);
  wideSky.layout(aspect, CUT);
  path.pose(camera, u);
  const placed = flight.at(u, camera);
  wideSky.turn(placed, gradeAt('wideSky', u), u, camera);
  return { camera, sky: placed.frame };
}

type View = readonly [width: number, height: number];

/** How far the machines and the stars in the middle of the still are from where the canvas has them, at most, in pixels. */
function worst(u: number, [width, height]: View): { machines: number; sky: number } {
  const still = cover(width, height);
  const lay = layOverStill(u, { width, height }, still);
  if (!lay) return { machines: Infinity, sky: Infinity };
  const taken = shot(shapeOf(still), u);
  const film = shot(width / height, u, fitFor({ width, height }), fitsBeside({ width, height }));
  const most = { machines: 0, sky: 0 };
  for (const across of [-0.5, 0, 0.5]) {
    for (const up of [-0.5, 0, 0.5]) {
      const machine = new THREE.Vector3(across, up, 0.5).unproject(taken.camera);
      // the same place in the still, as a way in the galaxy, and where the film has that
      const star = machine.clone().sub(taken.camera.position).applyMatrix3(taken.sky.clone().transpose());
      const things = { machines: machine, sky: star.applyMatrix3(film.sky).add(film.camera.position) };
      for (const kind of ['machines', 'sky'] as const) {
        const seen = things[kind].project(film.camera);
        const x = width / 2 + (lay.scale * seen.x * width) / 2 + lay.x;
        const y = height / 2 - (lay.scale * seen.y * height) / 2 + lay.y;
        const off = Math.hypot(x - still.x - ((across + 1) / 2) * still.width, y - still.y - ((1 - up) / 2) * still.height);
        most[kind] = Math.max(most[kind], off);
      }
    }
  }
  return most;
}

/** px. The page itself moves things there by about thirty, as it pushes the still in while its act goes by (act-push): a few more are no jump. */
const NEAR = 4;
/**
 * By how many px more than the machines the sky may be off: the canvas is laid by their camera alone. An upright still is a
 * phone's, and the window a tablet's. Both have the core at the same share of their picture, but not in the same shape. A
 * window wider than the composed shape differs from its still like that too, only less. A narrower one has the sky of that
 * shape, which is the still's but for a few pixels.
 */
const STRAYS = { upright: 20, wider: 10, narrower: NEAR };
/** Times that in the dive: there the sky is turned with the lens, and not with the world that the canvas is laid by. */
const DIVES = 1.5;
function strays(id: ActId, [width, height]: View): number {
  const aspect = width / height;
  const most = STRAYS[isTall(aspect) ? 'upright' : aspect > COMPOSED_FOR ? 'wider' : 'narrower'];
  return id === 'chimera' ? DIVES * most : most;
}

const WINDOWS = [
  [1440, 900],
  [1920, 1080],
  [1920, 934],
  [1280, 540],
  [1280, 1290],
  [1280, 960],
  [1024, 768],
  [960, 934],
  // the half of a large screen
  [960, 1040],
  [820, 1180],
] as const;

/** Here the roll call had to be fitted into the window, and in the two narrow ones it still is. */
const SMALL = [
  [1024, 700],
  [1024, 768],
  [1280, 720],
  [1366, 768],
] as const;

describe('the film over the still', () => {
  it.each(WINDOWS)('shows the opening where the still has it, %d x %d', (...view) => {
    expect(worst(0, view).machines).toBeLessThan(NEAR);
  });

  it('is zoomed in by as much as the picture would have shrunk', () => {
    const zoom = (width: number, height: number) =>
      layOverStill(0, { width, height }, cover(width, height))?.scale ?? 0;
    expect(zoom(1440, 900)).toBeCloseTo(1.02, 2);
    expect(zoom(1920, 1080)).toBeCloseTo(1.06, 2);
    expect(zoom(1280, 1290)).toBeCloseTo(1.45, 1);
  });

  it('does so in every act before the far side', () => {
    for (const { id, rest } of ACTS.slice(0, -1)) {
      expect(worst(rest, [1920, 1080]).machines, id).toBeLessThan(NEAR);
    }
  });

  it.each(WINDOWS)('has the stars where the still has them too, in each of these acts, %d x %d', (...view) => {
    for (const { id, rest } of ACTS.slice(0, -1)) {
      // a tablet's line-up is not laid over its still at all
      if (id === 'gateway' && isTall(view[0] / view[1])) continue;
      const { machines, sky } = worst(rest, view);
      expect(sky, id).toBeLessThan(machines + strays(id, view));
    }
  });

  it.each(SMALL)('lays the roll call over its still where that had room for everything, %d x %d', (...view) => {
    const { rest } = actById('gateway');
    expect(worst(rest, view).machines).toBeLessThan(NEAR);
  });

  it('never bares the page beside the canvas', () => {
    for (const [width, height] of [...WINDOWS, [2560, 1080] as const]) {
      for (const { rest } of ACTS) {
        const lay = layOverStill(rest, { width, height }, cover(width, height));
        if (!lay) continue;
        expect(lay.scale).toBeGreaterThanOrEqual(1);
        expect(Math.abs(lay.x)).toBeLessThanOrEqual(((lay.scale - 1) * width) / 2 + 1e-6);
        expect(Math.abs(lay.y)).toBeLessThanOrEqual(((lay.scale - 1) * height) / 2 + 1e-6);
      }
    }
  });

  it('holds on the far side', () => {
    const { rest } = actById('this-site');
    expect(layOverStill(rest, { width: 1920, height: 1080 }, cover(1920, 1080))?.scale).toBeCloseTo(1.06, 2);
  });

  it('is not laid where the camera is elsewhere: between two rests, or with a tablet’s own camera', () => {
    expect(layOverStill(0.5, { width: 1440, height: 900 }, cover(1440, 900))).toBeNull();
    const { rest } = actById('gateway');
    expect(layOverStill(rest, { width: 820, height: 1180 }, cover(820, 1180))).toBeNull();
  });

  it('is not laid on a still that is not there yet', () => {
    expect(layOverStill(0, { width: 1440, height: 900 }, { x: 0, y: 0, width: 0, height: 0 })).toBeNull();
  });
});
