// A graphics context without a GPU: it takes every call, draws nothing, and
// counts what it is asked to make. three.js runs on it, so the engine can be
// tested as a whole.

/** What three.js reads a number, a list or a text from; everything else is answered with a large number. */
const LARGE = 4096;
/** of KHR_parallel_shader_compile: whether the driver is done with a program */
const COMPLETION_STATUS = 0x91b1;
/** those that every GPU this film runs on has */
const EXTENSIONS = /^(EXT_color_buffer|OES_texture|EXT_texture_filter_anisotropic|KHR_parallel_shader_compile)/;
/** A draw of more pixels than this keeps a GPU busy for longer than a frame, with what the galaxy is made by. */
const MUCH = 2 ** 19;
/** An output of a fragment shader, by its place. */
const OUTPUT = /layout\s*\(\s*location\s*=\s*\d+\s*\)\s*out\b/g;
const DRAWS = { drawArrays: 2, drawElements: 1, drawArraysInstanced: 2, drawElementsInstanced: 1 } as const;
const KINDS = ['Texture', 'Buffer', 'Framebuffer', 'Renderbuffer', 'Program', 'Shader', 'VertexArray'] as const;

/** How a program drew for the first time. */
export interface FirstDraw {
  source: string;
  /** pixels of what it drew onto */
  area: number;
  /** the corners came as whole numbers, which a shader is not compiled for before it draws */
  isWhole: boolean;
  /** how many pictures it drew at once */
  outputs: number;
}

export interface FakeGpu {
  canvas: HTMLCanvasElement;
  /** how many things of all kinds are on it now, and how many there ever were */
  held(): number;
  made(): number;
  /** the driver is not done with programs whose source matches until this is called again without one */
  delay(source?: RegExp): void;
  /** programs whose source matches are refused */
  refuse(source: RegExp): void;
  /** the sources of the programs it was asked about while it had much to draw: a real one answers once that is done, and the page waits */
  heldUpBy(): readonly string[];
  /** of every program that has drawn, in that order; and the sources of those that never did */
  firstDraws(): readonly FirstDraw[];
  undrawn(): readonly string[];
  /** the browser takes the context away */
  lose(): void;
}

export function fakeGpu(): FakeGpu {
  const canvas = document.createElement('canvas');
  const things = new Set<object>();
  const sources = new WeakMap<object, string>();
  const shaders = new WeakMap<object, object[]>();
  const heldUp: string[] = [];
  const firstDraws = new Map<object, FirstDraw>();
  const linked = new Set<object>();
  let program: object | null = null;
  /** what draws go to and where their corners come from, and what is known of each of those */
  let framebuffer: object | null = null;
  let vertexArray: object | null = null;
  const outputs = new WeakMap<object, number>();
  const wholes = new WeakSet<object>();
  let made = 0;
  /** pixels of the target that is drawn to, and whether it has been given much to draw since it was last waited for */
  let area = 0;
  let isBusy = false;
  let isLost = false;
  let refused: RegExp | undefined;
  let delayed: RegExp | undefined;
  const isRefused = (shader: object) => refused?.test(sources.get(shader) ?? '') ?? false;
  const isDelayed = (shader: object) => delayed?.test(sources.get(shader) ?? '') ?? false;

  const sourceOf = (one: object) => (shaders.get(one) ?? []).map((shader) => sources.get(shader)).join('\n');
  const noteDraw = (corners: number, copies = 1) => {
    if (!program || !corners || !copies || firstDraws.has(program)) return;
    const source = sourceOf(program);
    const most = framebuffer ? (outputs.get(framebuffer) ?? 1) : 1;
    firstDraws.set(program, {
      source,
      area,
      isWhole: vertexArray !== null && wholes.has(vertexArray),
      outputs: Math.min(most, source.match(OUTPUT)?.length ?? 1),
    });
  };

  /** what a constant of the context is, which has to be one number wherever it is read */
  const constants = new Map<string, number>();
  const constant = (name: string): number => {
    if (!constants.has(name)) constants.set(name, constants.size + 1);
    return constants.get(name) as number;
  };
  const answers: Record<string, unknown> = {
    canvas,
    drawingBufferWidth: 300,
    drawingBufferHeight: 150,
    isContextLost: () => isLost,
    getContextAttributes: () => ({ alpha: false, antialias: false }),
    getExtension: (name: string) => (EXTENSIONS.test(name) ? {} : null),
    getSupportedExtensions: () => [],
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getParameter: (what: number) => {
      if (what === constant('VERSION')) return 'WebGL 2.0';
      if (what === constant('SCISSOR_BOX') || what === constant('VIEWPORT')) return [0, 0, 300, 150];
      return LARGE;
    },
    // whoever waits for this has waited for all it was given
    fenceSync: () => {
      isBusy = false;
      return {};
    },
    viewport: (_x: number, _y: number, width: number, height: number) => void (area = width * height),
    linkProgram: (one: object) => void linked.add(one),
    useProgram: (one: object | null) => void (program = one),
    bindVertexArray: (one: object | null) => void (vertexArray = one),
    bindFramebuffer: (_target: number, one: object | null) => void (framebuffer = one),
    drawBuffers: (buffers: readonly number[]) => void (framebuffer && outputs.set(framebuffer, buffers.length)),
    // the corners are the one thing that it says a program reads
    getActiveAttrib: () => ({ name: 'position', type: constant('FLOAT_VEC3'), size: 1 }),
    getAttribLocation: () => 0,
    vertexAttribPointer: (_at: number, _size: number, type: number, isNormalized: boolean) => {
      if (!vertexArray) return;
      if (type === constant('FLOAT') || isNormalized) wholes.delete(vertexArray);
      else wholes.add(vertexArray);
    },
    getSyncParameter: () => constant('SIGNALED'),
    getProgramParameter: (program: object, what: number) => {
      const parts = shaders.get(program) ?? [];
      if (what === COMPLETION_STATUS) return !parts.some(isDelayed);
      if (what === constant('LINK_STATUS')) return !parts.some(isRefused);
      if (what === constant('ACTIVE_ATTRIBUTES')) return 1;
      return what === constant('ACTIVE_UNIFORMS') ? 0 : true;
    },
    getProgramInfoLog: (program: object) => {
      if (isBusy) heldUp.push(sourceOf(program));
      return '';
    },
    getShaderInfoLog: (shader: object) => (isRefused(shader) ? 'ERROR: 0:1: refused' : ''),
    getShaderParameter: (shader: object) => !isRefused(shader),
    checkFramebufferStatus: () => constant('FRAMEBUFFER_COMPLETE'),
    getError: () => 0,
    shaderSource: (shader: object, source: string) => void sources.set(shader, source),
    attachShader: (program: object, shader: object) =>
      void shaders.set(program, [...(shaders.get(program) ?? []), shader]),
  };
  for (const [name, countAt] of Object.entries(DRAWS)) {
    answers[name] = (...given: number[]) => {
      noteDraw(given[countAt], name.endsWith('Instanced') ? given[given.length - 1] : 1);
      isBusy ||= area > MUCH;
    };
  }
  for (const kind of KINDS) {
    answers[`create${kind}`] = () => {
      const thing = {};
      things.add(thing);
      made++;
      return thing;
    };
    answers[`delete${kind}`] = (thing: object) => void things.delete(thing);
  }
  const nothing = () => undefined;
  const gl = new Proxy(answers, {
    get(target, name) {
      // a promise must not take it for another one
      if (typeof name !== 'string' || name === 'then') return undefined;
      if (name in target) return target[name];
      return /^[A-Z][A-Z0-9_]*$/.test(name) ? constant(name) : nothing;
    },
  });
  canvas.getContext = (() => gl) as unknown as HTMLCanvasElement['getContext'];
  return {
    canvas,
    held: () => things.size,
    made: () => made,
    delay: (source) => void (delayed = source),
    refuse: (source) => void (refused = source),
    heldUpBy: () => heldUp,
    firstDraws: () => [...firstDraws.values()],
    undrawn: () => [...linked].filter((one) => !firstDraws.has(one)).map(sourceOf),
    lose: () => {
      isLost = true;
      canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    },
  };
}
