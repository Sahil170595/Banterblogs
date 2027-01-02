// The first graphics context of a page waits until the GPU is awake and its
// driver loaded, which can take most of a second. This worker does the waiting,
// and says whether what woke up is a GPU at all, and one that compiles beside the page.

import { FILM_CONTEXT_ATTRIBUTES } from '../../filmGate';
import { isFit } from './gpu';
import type { GpuAnswer } from './wake';

const open = (attributes: Partial<typeof FILM_CONTEXT_ATTRIBUTES>) =>
  new OffscreenCanvas(1, 1).getContext('webgl2', {
    depth: false,
    antialias: false,
    powerPreference: 'high-performance',
    ...attributes,
  });

function ask(): GpuAnswer {
  try {
    const gl = open(FILM_CONTEXT_ATTRIBUTES);
    if (!gl) return open({}) ? 'unfit' : 'unknown';
    // opening it is not enough: this waits until the driver answers
    gl.getParameter(gl.VERSION);
    return isFit(gl) ? 'ready' : 'unfit';
  } catch (error) {
    // no such canvas in this browser: the page asks for its own context, and waits itself
    console.info('[landing film] could not wake the GPU from a worker', error);
    return 'unknown';
  }
}

postMessage(ask());
close();
