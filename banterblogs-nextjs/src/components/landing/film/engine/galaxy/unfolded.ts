import * as THREE from 'three';
import { Pass, uniform, type PassRenderer } from '../hole/passes';
import type { ProgramQueue } from '../programQueue';
import { UNFOLD_FRAGMENT } from './shaders/unfolded';

// What a look into the galaxy finds is packed into four whole numbers for each pixel. For every pixel of the picture
// four of those would be read for the light and nine or more for the stars, and a small GPU takes longest over numbers so wide.
// So they are laid out once in two textures: the light, which the GPU can smooth by itself, and the stars.

/** So many of its widths from its middle a star has less than a fiftieth of its light left, and may end there. */
const SEEN = 1.6;

export class Unfolded {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly pass: Pass;
  /** for whoever puts the picture together */
  readonly uniforms;

  constructor(seen: THREE.WebGLRenderTarget) {
    this.target = new THREE.WebGLRenderTarget(1, 1, { count: 2, type: THREE.HalfFloatType, depthBuffer: false });
    const [light, stars] = this.target.textures;
    stars.type = THREE.UnsignedByteType;
    stars.minFilter = stars.magFilter = THREE.NearestFilter;
    this.pass = new Pass(UNFOLD_FRAGMENT, { tSeen: uniform(seen.texture) });
    this.uniforms = { tSky: uniform(light), tStars: uniform(stars), uWidths: uniform(new THREE.Vector2(1, 1)), uReach: uniform(1) };
  }

  /** widths: a pixel of it, in widths of a star */
  draw(drawer: PassRenderer, { width, height }: THREE.WebGLRenderTarget, widths: THREE.Vector2Tuple): void {
    if (this.target.width !== width || this.target.height !== height) this.target.setSize(width, height);
    this.uniforms.uWidths.value.set(...widths);
    this.uniforms.uReach.value = Math.ceil(SEEN / Math.min(...widths));
    drawer.draw(this.pass, this.target);
  }

  /** It has two outputs, so the driver compiles it once more at its first draw. */
  async warm(queue: ProgramQueue, drawer: PassRenderer): Promise<void> {
    await queue.send(() => drawer.compile(this.pass, this.target));
    await queue.draw(() => drawer.run(() => drawer.draw(this.pass, this.target)));
  }

  dispose(): void {
    this.target.dispose();
    this.pass.material.dispose();
  }
}
