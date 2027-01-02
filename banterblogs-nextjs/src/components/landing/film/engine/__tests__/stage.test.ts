import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Stage } from '../stage';

// What the solid world is drawn to.

// it photographs its rooms as it is made, which takes a GPU
vi.mock('../darkroom', () => ({ Darkroom: class {} }));

const stageOf = (high: boolean) => {
  const stage = new Stage({ shadowMap: { needsUpdate: false } } as unknown as THREE.WebGLRenderer, high);
  stage.resize(1440, 900, true);
  return stage;
};

describe('a picture that stands', () => {
  it('is drawn with more samples on a small GPU, at the size it has', () => {
    const stage = stageOf(false);
    expect(stage.atRest).not.toBe(stage.main);
    expect(stage.atRest.samples).toBeGreaterThan(stage.main.samples);
    expect(stage.atRest).toBe(stage.atRest);
    const before = stage.atRest;
    const dropped = vi.fn();
    before.addEventListener('dispose', dropped);
    stage.resize(800, 600, true);
    expect(dropped).toHaveBeenCalledTimes(1);
    expect([stage.atRest.width, stage.atRest.height]).toEqual([800, 600]);
  });

  it('is drawn to the same target as any other where that has them all', () => {
    const stage = stageOf(true);
    expect(stage.atRest).toBe(stage.main);
  });
});
