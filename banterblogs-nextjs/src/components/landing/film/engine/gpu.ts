// Waiting for the graphics processor without holding the page.

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface IdleOptions {
  /** ms between two looks */
  poll: number;
  /** false once nobody waits any more */
  wanted: () => boolean;
}

/** A target of one pixel that nobody sees. */
interface Pixel {
  target: WebGLFramebuffer;
  colour: WebGLRenderbuffer;
}

function makePixel(gl: WebGL2RenderingContext): Pixel {
  const [target, colour] = [gl.createFramebuffer(), gl.createRenderbuffer()];
  gl.bindRenderbuffer(gl.RENDERBUFFER, colour);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
  gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  onto(gl, target, () => gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour));
  return { target, colour };
}

/** Does this to a target, and leaves the context as it was. */
function onto(gl: WebGL2RenderingContext, target: WebGLFramebuffer, work: () => void): void {
  // the browser knows it itself: nothing is asked of the GPU
  const before = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
  work();
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, before);
}

/**
 * Gives the GPU next to nothing to do. NVIDIA's driver holds the last of what it was given back for a quarter of a second
 * unless more comes, and a clear to the shade that the pixel has is not more.
 */
function nudge(gl: WebGL2RenderingContext, { target }: Pixel, shade: number): void {
  const isCut = gl.isEnabled(gl.SCISSOR_TEST);
  if (isCut) gl.disable(gl.SCISSOR_TEST);
  onto(gl, target, () => gl.clearBufferfv(gl.COLOR, 0, [shade, shade, shade, shade]));
  if (isCut) gl.enable(gl.SCISSOR_TEST);
  gl.flush();
}

/** Resolves when the GPU has done all it was given. To ask it anything before that would hold the page until it has. */
export async function gpuIdle(gl: WebGL2RenderingContext, { poll, wanted }: IdleOptions): Promise<void> {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  // a lost context gives none
  if (!fence) return;
  gl.flush();
  const isDone = () => gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED;
  // made anew for each wait: one that is kept would be gone for the next film on this context, and the clear would then
  // land on the picture
  let pixel: Pixel | null = null;
  for (let looks = 0; wanted() && !gl.isContextLost() && !isDone(); looks++) {
    pixel ??= makePixel(gl);
    nudge(gl, pixel, looks % 2);
    await sleep(poll);
  }
  gl.deleteFramebuffer(pixel?.target ?? null);
  gl.deleteRenderbuffer(pixel?.colour ?? null);
  gl.deleteSync(fence);
}

/** The GPU by name, or nothing where the browser keeps it to itself. */
export function gpuName(gl: WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
}

/** What draws on the CPU. Browsers do not always count it as a caveat: Chrome's own, Mesa's two and Windows'. */
const SOFTWARE = /SwiftShader|llvmpipe|softpipe|Basic Render/i;
const isSoftware = (gpu: string): boolean => SOFTWARE.test(gpu);

/**
 * Whether the film may be drawn here. Without this extension (Firefox) the browser compiles on the page's own thread, and
 * the film's programs held the page for 17 to 42 seconds.
 */
export const isFit = (gl: WebGL2RenderingContext): boolean =>
  gl.getExtension('KHR_parallel_shader_compile') !== null && !isSoftware(gpuName(gl));

// AMD's have a number with an M, or none at all: a card of its own is an RX or a Pro. Apple's in Chrome
// have the chip's name, and count as fast: none was measured.
const INTEGRATED = /Intel|UHD|Iris|Mali|Adreno|PowerVR|Apple GPU|Radeon(\(TM\))? ((RX )?Vega \d+ |R\d )?Graphics|Radeon(\(TM\))? \d{3}M\b/i;
/** One that shares its memory and its power with the rest of the device, or is none at all. */
export const isIntegrated = (gpu: string): boolean => INTEGRATED.test(gpu) || isSoftware(gpu);
