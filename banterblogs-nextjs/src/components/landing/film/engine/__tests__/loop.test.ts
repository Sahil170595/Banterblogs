import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gateway, thisSite } from '../../acts';
import { fitsBeside } from '../beside';
import { fitFor } from '../fit';
import { LensFlight } from '../lensFlight';
import { darkness } from '../lightRig';
import { LineUpOrbit } from '../lineUp';
import { gradeAt } from '../look';
import type { Loop, LoopOptions } from '../loop';
import { CameraPath } from '../path';
import { swayAt } from '../picture';
import { Resolution } from '../resolution';
import { FILM_END, timedAct } from '../timeline';
import { WideSky } from '../wideSky';
import { NO_PLATES, dummy, run } from './runLoop';

// The film's own time, without a GPU.

/** what the light on a machine is multiplied by while its name is pointed at */
const LIT = 2.4;

describe('the loop', () => {
  it('glides after the scroll, and jumps when it is told to', () => {
    const { loop, frames, u } = run();
    frames(1);
    loop.setTarget(4);
    frames(1);
    expect(u()).toBeGreaterThan(0);
    expect(u()).toBeLessThan(1);
    frames(300);
    expect(u()).toBeCloseTo(4, 3);
    loop.jump(9);
    frames(1);
    expect(u()).toBe(9);
  });

  it('stays inside the film', () => {
    const { loop, frames, u } = run();
    loop.jump(99);
    frames(1);
    expect(u()).toBe(FILM_END);
    loop.jump(-3);
    frames(1);
    expect(u()).toBe(0);
  });

  it('waits where the machines end, and glides on when the next one is in', () => {
    const { loop, frames, u, setLimit } = run();
    setLimit(1.5);
    loop.jump(6);
    frames(30);
    expect(u()).toBe(1.5);
    setLimit(3);
    frames(400);
    expect(u()).toBeCloseTo(3, 3);
    setLimit(FILM_END);
    frames(1);
    // it was sent there at once, so it is there once it can be
    expect(u()).toBe(6);
  });

  it('draws on while time goes by, and stops when nothing can change any more', () => {
    const drifting = run();
    drifting.frames(100);
    expect(drifting.frames(50)).toBe(50);
    drifting.loop.setPaused(true);
    drifting.frames(100);
    expect(drifting.frames(50)).toBe(0);
    drifting.loop.setTarget(2);
    expect(drifting.frames(1)).toBe(1);
  });

  it.each([60, 240])('follows a jump and a slow scroll while it is paused, at %s frames a second', (rate) => {
    const { loop, frames, u } = run();
    const seconds = (count: number) => frames(count * rate, 1000 / rate);
    loop.setPaused(true);
    seconds(2);
    expect(seconds(1)).toBe(0);
    // the keyboard brings another act up
    loop.jump(4.7);
    seconds(1);
    expect(u()).toBe(4.7);
    // slower than what counts as standing
    let to = 4.7;
    for (let i = 0; i < 6 * rate; i++) {
      loop.setTarget((to += 0.1 / rate));
      frames(1, 1000 / rate);
      expect(to - (u() ?? 0)).toBeLessThan(0.05);
    }
    seconds(4);
    expect(u()).toBeCloseTo(to, 3);
    expect(seconds(1)).toBe(0);
  });

  it('stops ambient time while it is paused', () => {
    const { loop, frames, drawn } = run();
    frames(10);
    loop.setPaused(true);
    frames(1);
    const { time } = drawn[drawn.length - 1];
    frames(20);
    expect(drawn.at(-1)?.time).toBe(time);
    loop.setPaused(false);
    frames(20);
    expect(drawn.at(-1)?.time).toBeGreaterThan(time ?? 0);
  });

  it('does not count a gap in its frames as time that went by', () => {
    const { loop, frames, drawn } = run();
    frames(2);
    const before = drawn.at(-1)?.time ?? 0;
    frames(1, 60_000);
    expect((drawn.at(-1)?.time ?? 0) - before).toBeCloseTo(0.1, 6);
    loop.stop();
    expect(frames(5)).toBe(0);
    loop.start();
    expect(frames(1)).toBe(1);
  });

  it('holds its frames while something asks the GPU a question', () => {
    const { frames, pace } = run();
    pace.isHeld = true;
    expect(frames(5)).toBe(0);
    pace.isHeld = false;
    pace.interrupted = true;
    expect(frames(1)).toBe(1);
    expect(pace.interrupted).toBe(false);
  });

  it('gives the glow of the sky up in a hard fling, and has it back when the picture can be looked at', () => {
    const { loop, frames, drawn } = run({ resolution: new Resolution({ tier: 'high' }) });
    const glow = () => drawn[drawn.length - 1].params.glow;
    frames(2);
    expect(glow()).toBe(1);
    loop.setTarget(FILM_END);
    frames(12);
    expect(glow()).toBeLessThan(1);
    frames(300);
    expect(glow()).toBe(1);
  });

  /** ms a frame takes on the way, and seconds of rest, in which every rung is taken back */
  const ON_THE_WAY = [28, 33, 45];
  const RESTS = 20;
  it.each(['high', 'low'] as const)('shows the sharpness it has got back while it is paused: tier %s', (tier) => {
    for (const rate of [60, 75]) {
      for (const late of ON_THE_WAY) {
        for (let count = 40; count <= 320; count += 40) {
          const resolution = new Resolution({ tier });
          const { loop, frames, drawn } = run({ resolution, high: tier === 'high' });
          resolution.startJudging(0);
          loop.setPaused(true);
          loop.jump(6);
          frames(rate, 1000 / rate);
          for (let i = 1; i <= count; i++) {
            loop.setTarget(6 + (0.7 * i) / count);
            frames(1, late);
          }
          expect(resolution.glow).toBeLessThan(1);
          frames(RESTS * rate, 1000 / rate);
          expect(resolution.glow).toBe(1);
          expect(drawn.at(-1)?.params.glow, `${count} frames of ${late} ms, then ${rate} a second`).toBe(1);
          expect(frames(rate, 1000 / rate)).toBe(0);
        }
      }
    }
  });

  it('makes everything that an act may ask for when the archive is in, and again at a new size', () => {
    const { loop, frames, stage } = run();
    frames(2);
    expect(stage.settle).not.toHaveBeenCalled();
    loop.addMachine({ id: 'archive', rig: Object.assign(dummy('archive'), { look: () => {}, keepTo: () => {}, plates: NO_PLATES }) });
    frames(3);
    expect(stage.settle).toHaveBeenCalledTimes(1);
    loop.resize(800, 600);
    frames(3);
    expect(stage.settle).toHaveBeenCalledTimes(2);
  });

  it('draws the archive with more samples as soon as it stands, and with few again on the way', () => {
    const { loop, frames, drawn, stage } = run();
    loop.addMachine({ id: 'archive', rig: Object.assign(dummy('archive'), { look: () => {}, keepTo: () => {}, plates: NO_PLATES }) });
    loop.jump(FILM_END);
    frames(4);
    expect(drawn.at(-1)?.scene?.target).toBe(stage.atRest);
    loop.setTarget(FILM_END - 1);
    frames(4);
    expect(drawn.at(-1)?.scene?.target).toBe(stage.main);
  });

  it('unrolls the archive between the moments its act gives, and lets it fall in before', () => {
    const { loop, frames } = run();
    const update = vi.fn();
    const rig = Object.assign(dummy('archive'), { look: () => {}, keepTo: () => {}, plates: NO_PLATES, update });
    loop.addMachine({ id: 'archive', rig });
    const archiveAt = (k: number) => {
      loop.jump(timedAct('this-site').at(k));
      frames(1);
      const [unrolled, , drift] = update.mock.calls.at(-1) ?? [];
      return { unrolled, drift };
    };
    const { unroll, drift } = thisSite.hall;
    expect(archiveAt(unroll[0]).unrolled).toBeCloseTo(0, 6);
    expect(archiveAt((unroll[0] + unroll[1]) / 2).unrolled).toBeCloseTo(0.5, 6);
    expect(archiveAt(unroll[1]).unrolled).toBeCloseTo(1, 6);
    expect(archiveAt((drift[0] + drift[1]) / 2).drift).toBeCloseTo(0.5, 6);
    expect(archiveAt(drift[1]).drift).toBeCloseTo(0, 6);
  });
});

describe('a picture', () => {
  const CUT = timedAct('this-site').at(thisSite.hall.cut);
  const WINDOWS = { laptop: [1440, 900], 'low window': [1280, 560], phone: [390, 844] } as const;
  /**
   * The opening; the bridge, behind which an upright screen has the sky of a wide one; Echo, whose sky is dark; the words in
   * the black disc; and the line-up as the lens comes from the hole, stands, and flies on at it
   */
  const MOMENTS = [0, 4.7, 6.65, 9.8, 10.5, 11.1, 11.5];
  /** after the point: the picture's own camera sees to another distance, which the last few of a number show */
  const DIGITS = 9;

  it.each(Object.entries(WINDOWS))('has the lens and the sky where its parts put them one after another, on a %s', (_, [width, height]) => {
    const { loop, frames, drawn } = run();
    loop.resize(width, height);
    const aspect = width / height;
    const [path, flight, wideSky, lineUp] = [new CameraPath(), new LensFlight(), new WideSky(), new LineUpOrbit()];
    path.layout(aspect, fitFor({ width, height }), fitsBeside({ width, height }));
    flight.layout(aspect, path, CUT, height);
    wideSky.layout(aspect, CUT);
    lineUp.layout(aspect, path);
    const camera = new THREE.PerspectiveCamera();
    for (const u of MOMENTS) {
      loop.jump(u);
      frames(1);
      const { time, sky, lens } = drawn[drawn.length - 1];
      path.pose(camera, u, { time, amount: swayAt(u), pointer: loop.pointer });
      lineUp.fly(camera, flight.coreFor(u, camera), u, time);
      const placed = flight.at(u, camera);
      wideSky.turn(placed, gradeAt('wideSky', u), u, camera);
      lens.elements.forEach((part, i) => expect(part, `the lens at ${u}`).toBeCloseTo(camera.matrixWorld.elements[i], DIGITS));
      sky.frame.elements.forEach((part, i) => expect(part, `how the sky stands at ${u}`).toBeCloseTo(placed.frame.elements[i], DIGITS));
      expect(sky.sky, `how much of it there is at ${u}`).toBeCloseTo(placed.sky * gradeAt('sky', u), DIGITS);
      expect(sky.words, `the room for the words at ${u}`).toBeCloseTo(placed.words, DIGITS);
    }
  });
});

describe('a new size', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is taken with the next frame, which is drawn: a canvas that has just been resized is black', () => {
    const { loop, frames, renderer } = run();
    loop.setPaused(true);
    frames(100);
    expect(frames(1)).toBe(0);
    renderer.setSize.mockClear();
    for (const width of [1400, 1300, 1200]) loop.resize(width, 800);
    expect(renderer.setSize).not.toHaveBeenCalled();
    expect(frames(1)).toBe(1);
    // the ones in between were never seen
    expect(renderer.setSize.mock.calls.map(([width, height]) => [width, height])).toEqual([[1200, 800]]);
  });

  it('is laid out again when only the page has changed: with a scrollbar its words take another column', () => {
    const { loop, frames } = run();
    const layout = vi.spyOn(CameraPath.prototype, 'layout');
    const page = { width: 1020, height: 768 };
    const [without, beside] = [page, { ...page, queried: 1028 }].map(fitFor);
    const [moved, movedBeside] = [page, { ...page, queried: 1028 }].map(fitsBeside);
    expect(beside).not.toEqual(without);
    expect(movedBeside).not.toEqual(moved);
    loop.resize(page.width, page.height);
    frames(1);
    expect(layout).toHaveBeenCalledWith(1020 / 768, without, moved);
    loop.resize(page.width, page.height, undefined, 1028);
    frames(1);
    expect(layout).toHaveBeenCalledWith(1020 / 768, beside, movedBeside);
  });

  it('may come with another density: a window moved to another monitor, a page zoomed in', () => {
    vi.stubGlobal('devicePixelRatio', 1);
    const { loop, frames, renderer } = run({ resolution: new Resolution({ tier: 'high' }) });
    frames(1);
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1);
    vi.stubGlobal('devicePixelRatio', 1.5);
    loop.resize(1440, 900, 1.5);
    frames(1);
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1.5);
  });
});

describe('a GPU that is too slow for all the pixels', () => {
  const LATE = 60;
  const slowly = () => {
    vi.stubGlobal('devicePixelRatio', 1);
    const resolution = new Resolution({ tier: 'low' });
    const made = run({ high: false, resolution });
    made.frames(1);
    resolution.startJudging(0);
    return { ...made, resolution };
  };
  afterEach(() => vi.unstubAllGlobals());

  it('gets a picture of fewer, on the canvas as it is: a new size of that holds the page until every frame that is under way is drawn', () => {
    const { frames, renderer, hole, stage, resolution } = slowly();
    renderer.setSize.mockClear();
    renderer.setPixelRatio.mockClear();
    frames(200, LATE);
    const { density } = resolution;
    expect(density).toBeLessThan(1);
    const [width, height] = [Math.floor(1440 * density), Math.floor(900 * density)];
    expect(hole.resize).toHaveBeenLastCalledWith(width, height);
    expect(stage.resize).toHaveBeenLastCalledWith(width, height, false);
    expect(renderer.setSize).not.toHaveBeenCalled();
    expect(renderer.setPixelRatio).not.toHaveBeenCalled();
  });

  it('has a canvas with all of them in a new window too', () => {
    const { loop, frames, renderer, hole, resolution } = slowly();
    frames(200, LATE);
    loop.resize(1200, 800);
    frames(1, LATE);
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1);
    expect(renderer.setSize).toHaveBeenLastCalledWith(1200, 800, false);
    expect(hole.resize).toHaveBeenLastCalledWith(Math.floor(1200 * resolution.density), Math.floor(800 * resolution.density));
  });
});

it('a frame that cannot be drawn ends the film: it is said once, and nothing goes on waiting for it', () => {
  const { frames, hole, onError, release } = run();
  frames(2);
  release.mockClear();
  const broken = new Error('no such texture');
  hole.trace = () => {
    throw broken;
  };
  expect(frames(5)).toBe(0);
  expect(onError.mock.calls).toEqual([[broken]]);
  expect(release).toHaveBeenCalledTimes(1);
});

describe('a machine whose name is pointed at while the film stands', () => {
  it.each([60, 240])('comes up all the way, and then nothing is drawn any more: at %s frames a second', (rate) => {
    const { loop, frames } = run();
    const rig = dummy('echo');
    loop.addMachine({ id: 'echo', rig });
    loop.jump(timedAct('gateway').at(gateway.lineUp.calls.aside.at[3]));
    loop.setPaused(true);
    frames(100);
    const light = () => rig.materials.uniforms.kStage.value;
    const rest = light();
    loop.light('echo');
    frames(2 * rate, 1000 / rate);
    const lit = light();
    expect(lit / rest).toBeCloseTo(LIT, 9);
    expect(frames(10, 1000 / rate)).toBe(0);
    loop.light(null);
    frames(2 * rate, 1000 / rate);
    expect(light()).toBe(rest);
  });
});

describe("a machine's lights", () => {
  const levels = (over: Partial<LoopOptions>, before: (loop: Loop) => void) => {
    const film = run(over);
    const set = vi.fn();
    Object.assign(film.stage.lights, { set });
    before(film.loop);
    film.frames(1);
    film.loop.addMachine({ id: 'banterpacks', rig: dummy('banterpacks') });
    film.loop.jump(1.5);
    const keyPower = () => {
      film.frames(1);
      return (set.mock.calls.at(-1)?.[0] as ReturnType<typeof darkness>).keyPower;
    };
    return { first: keyPower(), later: (film.frames(90), keyPower()) };
  };

  it('come up once it is in', () => {
    const { first, later } = levels({}, (loop) => loop.jump(1));
    expect(first).toBeLessThan(later * 0.05);
    expect(later).toBeGreaterThan(0);
  });

  it('are up at once in the picture the page already shows, and while time stands', () => {
    const inStill = levels({}, () => {});
    expect(inStill.first).toBeCloseTo(inStill.later, 6);
    const paused = levels({}, (loop) => {
      loop.jump(1);
      loop.setPaused(true);
    });
    expect(paused.first).toBeCloseTo(paused.later, 6);
  });

  it('come up in the first picture too where no page shows it lit already', () => {
    const { first, later } = levels({ startsLit: false }, () => {});
    expect(first).toBeLessThan(later * 0.05);
    expect(later).toBeGreaterThan(0);
  });
});
