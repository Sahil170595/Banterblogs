import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FILM_CONTEXT_ATTRIBUTES,
  FILM_LAYOUT_QUERY,
  MIN_CORES,
  MIN_MEMORY_GB,
  allowsClip,
  allowsFilm,
  hasWebGL2,
  type ClipSignals,
  type FilmSignals,
} from '../filmGate';

// Who gets the film, who gets the clips, and who keeps the stills.

const capable: FilmSignals = { filmLayout: true, deviceMemoryGb: 8, logicalCores: 8, saveData: false };
const touch: ClipSignals = { reducedMotion: false, coarsePointer: true, saveData: false, effectiveType: '4g', hidden: false };

describe('the film', () => {
  it('runs on a capable device in the film layout, and where the browser does not say what it has', () => {
    expect(allowsFilm(capable)).toBe(true);
    expect(allowsFilm({ filmLayout: true })).toBe(true);
  });

  it.each([
    ['outside the film layout (touch, reduced motion, a small window)', { filmLayout: false }],
    ['on little memory', { deviceMemoryGb: MIN_MEMORY_GB / 2 }],
    ['on few cores', { logicalCores: MIN_CORES - 1 }],
    ['on a data saver', { saveData: true }],
  ] as [string, Partial<FilmSignals>][])('does not run %s', (_, signal) => {
    expect(allowsFilm({ ...capable, ...signal })).toBe(false);
  });

  // 1280x540 is a 1080p laptop at 150% with the bookmarks bar showing
  it('is laid out for a fine pointer, motion allowed and at least 768x520, and nothing else', () => {
    expect(FILM_LAYOUT_QUERY).toBe('(pointer: fine) and (prefers-reduced-motion: no-preference) and (min-width: 768px) and (min-height: 520px)');
  });
});

describe('the WebGL2 probe', () => {
  beforeEach(() => void vi.stubGlobal('OffscreenCanvas', class {}));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** a context that says it draws on `renderer` */
  function contextOn(renderer: string, lacks?: string) {
    const loseContext = vi.fn();
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fenceSync: () => null,
      getParameter: () => renderer,
      getExtension: (name: string) => (name === lacks ? null : name === 'WEBGL_lose_context' ? { loseContext } : {}),
    } as never);
    return { loseContext, getContext };
  }

  it('refuses software rendering, and gives its context back', () => {
    const { loseContext, getContext } = contextOn('ANGLE (NVIDIA GeForce)');
    expect(hasWebGL2()).toBe(true);
    expect(FILM_CONTEXT_ATTRIBUTES.failIfMajorPerformanceCaveat).toBe(true);
    expect(getContext).toHaveBeenCalledWith('webgl2', FILM_CONTEXT_ATTRIBUTES);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('knows software rendering by its name too: a browser may not call it a caveat', () => {
    const { loseContext } = contextOn('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)');
    expect(hasWebGL2()).toBe(false);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('says no where the shaders would be compiled on the page, and gives its context back', () => {
    const { loseContext } = contextOn('ANGLE (NVIDIA GeForce)', 'KHR_parallel_shader_compile');
    expect(hasWebGL2()).toBe(false);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('says no in a browser without OffscreenCanvas, before it asks for a context', () => {
    const { getContext } = contextOn('ANGLE (NVIDIA GeForce)');
    vi.stubGlobal('OffscreenCanvas', undefined);
    expect(hasWebGL2()).toBe(false);
    expect(getContext).not.toHaveBeenCalled();
  });

  it('says no where there is no such context', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(hasWebGL2()).toBe(false);
  });
});

describe('the clips', () => {
  it('play on touch devices only', () => {
    expect(allowsClip(touch)).toBe(true);
    // a fine-pointer visit on the stills has a weak GPU, and would decode on the CPU
    expect(allowsClip({ ...touch, coarsePointer: false })).toBe(false);
  });

  it.each([
    ['reduced motion', { reducedMotion: true }],
    ['a data saver', { saveData: true }],
    ['a slow-2g connection', { effectiveType: 'slow-2g' }],
    ['a 2g connection', { effectiveType: '2g' }],
    ['a 3g connection', { effectiveType: '3g' }],
    ['a hidden page', { hidden: true }],
  ] as [string, Partial<ClipSignals>][])('never load under %s', (_, signal) => {
    expect(allowsClip({ ...touch, ...signal })).toBe(false);
  });

  it('load where the browser does not say how it is connected (Safari)', () => {
    expect(allowsClip({ reducedMotion: false, coarsePointer: true, hidden: false })).toBe(true);
  });
});
