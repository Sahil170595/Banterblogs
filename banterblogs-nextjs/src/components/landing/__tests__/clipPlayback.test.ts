import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import tailwindConfig from '../../../../tailwind.config';
import { COVERED_MS, DRY_AFTER_MS, FULL_AFTER_MS, RESUME_ATTEMPTS, RESUME_COOLDOWN_MS, createClipPlayback, type ClipPlayback } from '../clipPlayback';
import type { ClipSource } from '../media';

// How one loop loads, comes in over its still and goes back to it. On a stand-in for the browser's own player, which
// says what Chrome and WebKit were seen to say; the component around it is in actClip.test.tsx.

const SOURCES: ClipSource[] = [
  { src: '/landing/film/chimera.aaaaaaaa.mp4', type: 'video/mp4; codecs="hvc1"', width: 1170, height: 2364, bytes: 1 },
  { src: '/landing/film/chimera.bbbbbbbb.mp4', type: 'video/mp4; codecs="avc1"', width: 936, height: 1892, bytes: 1 },
];
const SECONDS = 7;
const [HAVE_NOTHING, HAVE_CURRENT, HAVE_FUTURE, HAVE_ENOUGH] = [0, 2, 3, 4];
const INSIDE = { inView: true, mayMove: true };
const OUTSIDE = { inView: false, mayMove: true };
const HELD_STILL = { inView: true, mayMove: false };

let video: HTMLVideoElement;
let player: { readyState: number; loaded: number; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; load: ReturnType<typeof vi.fn> };
let frames: (() => void)[];
let shown: boolean[];
let onFailed: ReturnType<typeof vi.fn<() => void>>;
let playback: ClipPlayback;

const say = (type: string) => void video.dispatchEvent(new Event(type));
const files = () => video.querySelectorAll('source').length;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const present = () => frames.splice(0).forEach((callback) => callback());
/** so many seconds of the loop are here, `after` so many ms more, and the browser says what it makes of that */
const arrive = async (loaded: number, { after = 0, readyState = HAVE_ENOUGH, says = 'canplaythrough' } = {}) => {
  await pass(after);
  Object.assign(player, { loaded, readyState });
  say(says);
};
/** in view, on a line that carries it, and on screen */
const playing = async (loaded = SECONDS) => {
  playback.follow(INSIDE);
  await arrive(loaded, { after: 1000 });
  present();
};

beforeEach(() => {
  vi.useFakeTimers();
  frames = [];
  shown = [];
  onFailed = vi.fn();
  player = {
    readyState: HAVE_NOTHING,
    loaded: 0,
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    load: vi.fn(() => {
      Object.assign(player, { readyState: HAVE_NOTHING, loaded: 0 });
      video.currentTime = 0;
    }),
  };
  video = Object.defineProperties(document.createElement('video'), {
    readyState: { get: () => player.readyState },
    duration: { get: () => (player.readyState === HAVE_NOTHING ? NaN : SECONDS) },
    buffered: { get: () => ({ length: player.loaded > 0 ? 1 : 0, start: () => 0, end: () => player.loaded }) },
    currentTime: { value: 0, writable: true },
    playbackRate: { value: 1, writable: true },
    play: { get: () => player.play },
    pause: { get: () => player.pause },
    load: { get: () => player.load },
    requestVideoFrameCallback: { value: (callback: () => void) => frames.push(callback), configurable: true },
    cancelVideoFrameCallback: { value: () => void frames.splice(0) },
  });
  playback = createClipPlayback(video, SOURCES, { onShown: (next) => void shown.push(next), onFailed });
});

afterEach(() => {
  playback.dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('coming in', () => {
  it('loads nothing before its act is on, and then holds the loop at its first picture, out of sight', async () => {
    playback.follow(OUTSIDE);
    expect([files(), player.play.mock.calls.length]).toEqual([0, 0]);
    playback.follow(INSIDE);
    expect([...video.querySelectorAll('source')].map((source) => source.getAttribute('src'))).toEqual(SOURCES.map(({ src }) => src));
    // at a rate of 0 and not paused: a paused one is left half loaded on a mobile line
    expect([player.play.mock.calls.length, video.playbackRate, player.pause.mock.calls.length]).toEqual([1, 0, 0]);
    await pass(10_000);
    present();
    expect(shown).toEqual([]);
  });

  it('comes in when it can play through and a picture of it was presented', async () => {
    playback.follow(INSIDE);
    await arrive(0.3, { after: 300, readyState: HAVE_FUTURE, says: 'canplay' });
    expect(video.playbackRate).toBe(0);
    await arrive(4, { after: 1000 });
    expect([video.playbackRate, video.currentTime]).toEqual([1, 0]);
    expect(shown).toEqual([]);
    present();
    expect(shown).toEqual([true]);
  });

  // seen in Chrome at 10 Mbit/s: canplaythrough after 8 s, with 2.6 s of 7 loaded
  it('does not take the word of a browser that has merely stopped for a moment', async () => {
    playback.follow(INSIDE);
    await arrive(2.6, { after: 8000 });
    for (const loaded of [3.3, 4, 4.7]) await arrive(loaded, { after: 2150, says: 'progress' });
    expect(video.playbackRate).toBe(0);
    await arrive(6.3, { after: 4900, says: 'progress' });
    expect(video.playbackRate).toBe(1);
  });

  // seen in Chrome at 20 Mbit/s: begun with 5.1 s of 7, it loaded nothing for 2.7 s and was dry at 6.8 s
  it('knows that a browser loads nothing more until little is left ahead of the picture', async () => {
    playback.follow(INSIDE);
    await arrive(0.1, { after: 200, readyState: HAVE_CURRENT, says: 'loadedmetadata' });
    await arrive(5.1, { after: 13_900 });
    expect(video.playbackRate).toBe(0);
    await arrive(6.1, { after: 2800, says: 'progress' });
    expect(video.playbackRate).toBe(1);
  });

  it('stands at its first picture, the still\'s own, until it has covered that, and then runs', async () => {
    await playing();
    expect([shown, video.playbackRate]).toEqual([[true], 0]);
    await pass(COVERED_MS - 1);
    expect(video.playbackRate).toBe(0);
    await pass(1);
    expect([video.playbackRate, video.currentTime]).toEqual([1, 0]);
  });

  it('runs on when it was stopped and let go again while it came in', async () => {
    await playing();
    playback.follow(HELD_STILL);
    playback.follow(INSIDE);
    await pass(COVERED_MS);
    expect(video.playbackRate).toBe(1);
  });

  // not seen in any: by the standard a rate of 0 pauses nothing, but some players know only the two as one
  it('runs on in a browser that takes a rate of 0 for a pause', async () => {
    await playing();
    for (let i = 0; i <= RESUME_ATTEMPTS; i++) say('pause');
    const before = player.play.mock.calls.length;
    await pass(COVERED_MS);
    expect([video.playbackRate, player.play.mock.calls.length]).toEqual([1, before + 1]);
    say('pause');
    expect(player.play.mock.calls.length).toBe(before + 2);
  });

  it('left while it comes in, is held at its first picture when its act is on again', async () => {
    await playing(5);
    playback.follow(OUTSIDE);
    await pass(COVERED_MS);
    playback.follow(INSIDE);
    await pass(COVERED_MS);
    expect([files(), video.playbackRate]).toEqual([SOURCES.length, 0]);
  });

  it('runs on after a wait while it came in', async () => {
    await playing();
    say('waiting');
    await pass(COVERED_MS);
    expect([shown, video.playbackRate]).toEqual([[true], 1]);
  });

  it('goes by the speed at which pictures come, not by how long the first byte took', async () => {
    playback.follow(INSIDE);
    await arrive(0.2, { after: 2000, readyState: HAVE_CURRENT, says: 'loadedmetadata' });
    await arrive(1.6, { after: 1400 });
    expect(video.playbackRate).toBe(1);
  });

  it('goes with what it has when the browser can play and has loaded no more for a while', async () => {
    playback.follow(INSIDE);
    await arrive(2.6, { after: 8000 });
    await pass(FULL_AFTER_MS - 1);
    expect(video.playbackRate).toBe(0);
    await pass(1);
    expect(video.playbackRate).toBe(1);
  });

  it('but not while more of it comes', async () => {
    playback.follow(INSIDE);
    await arrive(0.2, { after: 1000, readyState: HAVE_CURRENT, says: 'loadedmetadata' });
    for (let loaded = 0.5; loaded < 2.5; loaded += 0.5) await arrive(loaded, { after: FULL_AFTER_MS - 1, says: 'progress' });
    expect(video.playbackRate).toBe(0);
    playback.follow(OUTSIDE);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('goes when all of it is here, if the browser never says that it can play through', async () => {
    playback.follow(INSIDE);
    await arrive(SECONDS, { after: 30_000, readyState: HAVE_CURRENT, says: 'progress' });
    expect(video.playbackRate).toBe(0);
    await arrive(SECONDS, { readyState: HAVE_FUTURE, says: 'canplay' });
    expect(video.playbackRate).toBe(1);
  });

  it('without frame callbacks, waits for playback time to advance', async () => {
    Reflect.deleteProperty(video, 'requestVideoFrameCallback');
    playback.follow(INSIDE);
    await arrive(SECONDS);
    say('timeupdate');
    expect(shown).toEqual([]);
    video.currentTime = 0.04;
    say('timeupdate');
    expect(shown).toEqual([true]);
  });

  it('waits for the line alone: no clock runs while it cannot start', async () => {
    playback.follow(INSIDE);
    expect(vi.getTimerCount()).toBe(0);
    await arrive(0.3, { after: 300, readyState: HAVE_CURRENT, says: 'stalled' });
    expect(vi.getTimerCount()).toBe(0);
    expect(player.play).toHaveBeenCalledTimes(1);
  });
});

describe('running dry', () => {
  // after it Chrome says 'playing' at once; WebKit says 'canplay', and 'playing' too late
  it.each(['playing', 'canplay'])('shows nothing of the short wait at each wrap (%s)', async (says) => {
    await playing();
    Object.assign(player, { readyState: HAVE_CURRENT });
    say('waiting');
    await arrive(SECONDS, { after: DRY_AFTER_MS - 1, says });
    await pass(DRY_AFTER_MS * 2);
    expect(shown).toEqual([true]);
  });

  it('gives the still back when it stands for longer, and comes in from its first picture when it can play through again', async () => {
    await playing(5);
    video.currentTime = 4.2;
    player.readyState = HAVE_CURRENT;
    say('waiting');
    await pass(DRY_AFTER_MS);
    expect(shown).toEqual([true, false]);
    // where it stood until the still covers it
    expect(video.currentTime).toBe(4.2);
    await pass(COVERED_MS);
    // loaded anew, from the cache on: after a pause or a seek Chrome loads but a little ahead, and it would soon be dry again
    expect([player.load.mock.calls.length, files(), video.currentTime, video.playbackRate]).toEqual([1, SOURCES.length, 0, 0]);
    present();
    expect(shown).toEqual([true, false]);
    await arrive(SECONDS);
    present();
    expect(shown).toEqual([true, false, true]);
  });

  it('comes in again at once if the rest of it came while the still did', async () => {
    await playing(5);
    player.readyState = HAVE_CURRENT;
    say('waiting');
    await pass(DRY_AFTER_MS);
    await arrive(SECONDS);
    await pass(COVERED_MS);
    expect([player.load.mock.calls.length, video.currentTime, video.playbackRate]).toEqual([0, 0, 1]);
  });

  it('covers it for as long as the stylesheet takes to fade', () => {
    expect(tailwindConfig.theme?.extend?.transitionDuration).toMatchObject({ morph: `${COVERED_MS}ms` });
  });
});

describe('its act goes', () => {
  it('ends a download that is not whole, and begins it again on return', async () => {
    playback.follow(INSIDE);
    await arrive(2, { after: 4000, says: 'progress' });
    playback.follow(OUTSIDE);
    expect([files(), player.load.mock.calls.length]).toEqual([0, 1]);
    playback.follow(INSIDE);
    expect([files(), video.playbackRate]).toEqual([SOURCES.length, 0]);
    await arrive(SECONDS);
    present();
    expect(shown).toEqual([true]);
  });

  it('does not take what the cache still has of it for the speed of the line', async () => {
    playback.follow(INSIDE);
    await arrive(1.4, { after: 3000, says: 'progress' });
    playback.follow(OUTSIDE);
    playback.follow(INSIDE);
    await arrive(0.2, { after: 40, readyState: HAVE_CURRENT, says: 'loadedmetadata' });
    await arrive(1.5, { after: 40 });
    await arrive(1.7, { after: 350, says: 'progress' });
    expect(video.playbackRate).toBe(0);
    await arrive(4.5, { after: 5000, says: 'progress' });
    expect(video.playbackRate).toBe(1);
  });

  it('ends it under its still if the loop was on screen', async () => {
    await playing(5);
    playback.follow(OUTSIDE);
    expect([shown, files(), player.pause.mock.calls.length]).toEqual([[true, false], SOURCES.length, 1]);
    await pass(COVERED_MS);
    expect(files()).toBe(0);
  });

  it('loads again if it is back before the still is', async () => {
    await playing(5);
    playback.follow(OUTSIDE);
    await pass(COVERED_MS / 2);
    playback.follow(INSIDE);
    await pass(COVERED_MS);
    expect([files(), video.currentTime, video.playbackRate]).toEqual([SOURCES.length, 0, 0]);
    await arrive(5, { after: 100, says: 'progress' });
    await arrive(6, { after: 1000, says: 'progress' });
    present();
    expect(shown).toEqual([true, false, true]);
  });

  it('keeps one that is whole, and goes on where it stood', async () => {
    await playing();
    video.currentTime = 3;
    playback.follow(OUTSIDE);
    expect(player.pause).toHaveBeenCalledTimes(1);
    await pass(COVERED_MS * 2);
    player.play.mockClear();
    playback.follow(INSIDE);
    expect([files(), video.currentTime, player.play.mock.calls.length, shown]).toEqual([SOURCES.length, 3, 1, [true]]);
  });
});

describe('held still (the stop control, a hidden tab, a page being left)', () => {
  it('stands on its picture while its act is on', async () => {
    await playing(5);
    playback.follow(HELD_STILL);
    await pass(COVERED_MS * 2);
    expect([player.pause.mock.calls.length, files(), shown]).toEqual([1, SOURCES.length, [true]]);
  });

  it('loads nothing that is not on screen yet', async () => {
    playback.follow(HELD_STILL);
    expect(files()).toBe(0);
    playback.follow(INSIDE);
    await arrive(2, { after: 4000, says: 'progress' });
    playback.follow(HELD_STILL);
    expect(files()).toBe(0);
  });
});

describe('when it cannot play', () => {
  const warning = () => vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  it('keeps the still, and ends the download, if the device refuses', async () => {
    const warn = warning();
    const refusal = new DOMException('low power mode', 'NotAllowedError');
    player.play.mockImplementation(() => Promise.reject(refusal));
    playback.follow(INSIDE);
    await pass(0);
    expect(warn).toHaveBeenCalledWith('[landing] clip could not play; keeping the still', refusal);
    expect([files(), onFailed.mock.calls.length, shown]).toEqual([0, 1, []]);
    playback.follow(OUTSIDE);
    playback.follow(INSIDE);
    expect([files(), player.play.mock.calls.length]).toEqual([0, 1]);
  });

  it('does so if none of its files can be read, and only then', async () => {
    const warn = warning();
    playback.follow(INSIDE);
    const [best, small] = video.querySelectorAll('source');
    best.dispatchEvent(new Event('error'));
    expect(onFailed).not.toHaveBeenCalled();
    small.dispatchEvent(new Event('error'));
    expect([onFailed.mock.calls.length, warn.mock.calls.length, files()]).toEqual([1, 1, 0]);
  });

  it('gives the still back if the file breaks off while it is on screen', async () => {
    warning();
    await playing(5);
    say('error');
    expect([shown, onFailed.mock.calls.length]).toEqual([[true, false], 1]);
    await pass(COVERED_MS);
    expect(files()).toBe(0);
  });

  // WebKit stopped a loop at its first wrap (it seeks to 0 and pauses)
  it('takes no pause of the browser for an answer, but not for ever', async () => {
    const warn = warning();
    await playing();
    await pass(COVERED_MS);
    player.play.mockClear();
    for (let pause = 0; pause < RESUME_ATTEMPTS + 3; pause++) say('pause');
    expect(player.play).toHaveBeenCalledTimes(RESUME_ATTEMPTS);
    expect(warn.mock.calls).toEqual([['[landing] clip keeps pausing itself; leaving it on its last frame']]);
    // one that ran for a while before pausing gets the retries back
    await pass(RESUME_COOLDOWN_MS + 1);
    say('pause');
    expect(player.play).toHaveBeenCalledTimes(RESUME_ATTEMPTS + 1);
  });
});

it('leaves nothing loading, listening or waiting behind', async () => {
  await playing(5);
  say('waiting');
  playback.dispose();
  expect([files(), player.load.mock.calls.length, vi.getTimerCount()]).toEqual([0, 1, 0]);
  player.play.mockClear();
  ['pause', 'canplaythrough', 'waiting', 'error'].forEach(say);
  await pass(COVERED_MS * 2);
  expect([player.play.mock.calls.length, shown, onFailed.mock.calls.length]).toEqual([0, [true], 0]);
});
