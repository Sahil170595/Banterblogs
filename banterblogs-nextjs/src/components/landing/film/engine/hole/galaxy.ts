import * as THREE from 'three';
import { Pass, lightTarget, uniform, type PassRenderer } from './passes';
import { ARMS_FRAGMENT, DRIFT_FRAGMENT, EDDY_FRAGMENT, SPACE_FRAGMENT } from './shaders/arms';
import { NOISE_FRAGMENT } from './shaders/noise';

// What the galaxy that the machines reflect is read from (traced.ts), made once: its arms seen from above, a block of
// noise, and the noise of its sky. The eddies of its gas are followed by doubling: a map of where the gas was a moment
// ago, read through itself, says where it was two moments ago.

/** Half the side of the map from above, in the lengths of the darkroom. The galaxy ends at its edge, short of the lens there (darkroom.ts). */
export const GALAXY_HALF = 12;
const FLOW_PIXELS = 1024;
const ARMS = { high: 2048, low: 1024 };
const SPACE = { high: 128, low: 64 };
const NOISE = 1024;
const FIRST_STEP = 0.004;
const DOUBLINGS = 7;
const ANISOTROPY = 8;

/** So many pixels lie between a height and the one that lies 1 above it, along the plane, where all the heights are needed. */
const SMEAR_FULL = 200;
/** The share of the heights that is enough from afar and from above. */
const LEAST_SHARE = 0.6;

/**
 * How many heights a ray is read at. Each height lies a little aside of the last in the picture: from afar and from
 * above by less than a pixel, from near and along the plane by so much that a line shows for every height.
 */
export function heightsFor(most: number, eye: THREE.Vector3, axis: THREE.Vector3, pixel: number): number {
  const away = eye.length();
  const above = Math.abs(eye.dot(axis)) / away;
  const smear = Math.sqrt(1 - above * above) / (Math.max(above, 1e-3) * away * pixel);
  return Math.round(most * Math.min(1, Math.max(LEAST_SHARE, smear / SMEAR_FULL)));
}

type Texture = THREE.Texture | null;

export class GalaxyMaps {
  readonly arms = uniform<Texture>(null);
  readonly space = uniform<Texture>(null);
  readonly noise = uniform<Texture>(null);
  private readonly half = uniform(GALAXY_HALF);
  private readonly eddies = new Pass(EDDY_FRAGMENT, { uHalf: this.half });
  private readonly drift = new Pass(DRIFT_FRAGMENT, {
    tFlow: uniform<Texture>(null),
    uStep: uniform(FIRST_STEP),
    uHalf: this.half,
    uBegin: uniform(true),
  });
  private readonly above = new Pass(ARMS_FRAGMENT, { tDrift: uniform<Texture>(null), uHalf: this.half });
  private readonly slice = new Pass(SPACE_FRAGMENT, { uSlice: uniform(0) });
  private readonly clouds = new Pass(NOISE_FRAGMENT, {});
  /** to be compiled before make() */
  readonly passes: readonly Pass[] = [this.eddies, this.drift, this.above, this.slice, this.clouds];
  private readonly made: { dispose(): void }[] = [];

  constructor(private readonly high: boolean) {}

  make(draw: PassRenderer): void {
    if (this.made.length) return;
    this.drawArms(draw);
    this.drawSpace(draw);
    this.drawNoise(draw);
  }

  private drawArms(draw: PassRenderer): void {
    const { eddies, drift, above } = this;
    const flow = () => lightTarget(FLOW_PIXELS, FLOW_PIXELS);
    let [now, next] = [flow(), flow()];
    draw.draw(eddies, next);
    for (let i = 0; i <= DOUBLINGS; i++) {
      drift.uniforms.tFlow.value = next.texture;
      drift.uniforms.uBegin.value = i === 0;
      draw.draw(drift, now);
      [now, next] = [next, now];
    }
    const side = this.high ? ARMS.high : ARMS.low;
    const arms = this.keep(
      lightTarget(side, side, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: ANISOTROPY }),
    );
    above.uniforms.tDrift.value = next.texture;
    draw.draw(above, arms);
    this.arms.value = arms.texture;
    for (const target of [now, next]) target.dispose();
  }

  private drawSpace(draw: PassRenderer): void {
    const depth = this.high ? SPACE.high : SPACE.low;
    const space = this.keep(
      new THREE.WebGL3DRenderTarget(depth, depth, depth, {
        depthBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
      }),
    );
    space.texture.wrapR = THREE.RepeatWrapping;
    for (let z = 0; z < depth; z++) {
      this.slice.uniforms.uSlice.value = (z + 0.5) / depth;
      draw.drawSlice(this.slice, space, z);
    }
    this.space.value = space.texture;
  }

  private drawNoise(draw: PassRenderer): void {
    const noise = this.keep(
      lightTarget(NOISE, NOISE, {
        type: THREE.UnsignedByteType,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        anisotropy: ANISOTROPY,
      }),
    );
    draw.draw(this.clouds, noise);
    this.noise.value = noise.texture;
  }

  private keep<T extends { dispose(): void }>(thing: T): T {
    this.made.push(thing);
    return thing;
  }

  dispose(): void {
    for (const thing of this.made) thing.dispose();
    for (const { material } of this.passes) material.dispose();
  }
}
