import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pace } from '../pace';
import { fakeGpu } from './fakeGpu';

// When work that could make the page wait for the GPU is let in.

describe('work that goes between two frames', () => {
  let clock = 1000;
  beforeEach(() => void vi.spyOn(performance, 'now').mockImplementation(() => clock));
  afterEach(() => void vi.restoreAllMocks());

  const open = () => {
    const gl = fakeGpu().canvas.getContext('webgl2') as WebGL2RenderingContext;
    const pace = new Pace(gl, {} as THREE.WebGLRenderer, new AbortController().signal);
    const held: boolean[] = [];
    return { pace, held, work: () => void held.push(pace.isHeld) };
  };

  it('is done at once where none are drawn', async () => {
    const { pace, held, work } = open();
    const done = pace.between(work);
    expect(held).toEqual([false]);
    await done;
    expect(pace.interrupted).toBe(false);
  });

  it('holds them back once the film runs, and not when it has stopped', async () => {
    const { pace, held, work } = open();
    pace.waitingNow()();
    clock += 16;
    await pace.between(work);
    expect(held).toEqual([true]);
    expect([pace.isHeld, pace.interrupted]).toEqual([false, true]);
    clock += 1000;
    await pace.between(work);
    expect(held).toEqual([true, false]);
  });
});
