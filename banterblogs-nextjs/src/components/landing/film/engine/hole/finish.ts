import * as THREE from 'three';
import { Pass, lightTarget, uniform, type PassRenderer } from './passes';
import type { HoleParams } from './quality';
import {
  BLOOM_DOWN_FRAGMENT,
  BLOOM_UP_FRAGMENT,
  BLUR_FRAGMENT,
  BLUR_SIZE_FRAGMENT,
  COMPOSITE_FRAGMENT,
} from './shaders/lens';

// From light to picture: depth of field, bloom, and the composite with the
// shutter, the streak, the tone curve and the grain.

const BLOOM_LEVELS = 6;
/** the level of the bloom that the streak across the picture is drawn from */
const STREAK_LEVEL = 4;
/** `aperture` is quoted for a blur buffer of so many lines */
const APERTURE_LINES = 450;
/** below this the lens is as good as a pinhole */
const PINHOLE = 0.01;

type Texture = THREE.Texture | null;
const texture = () => uniform<Texture>(null);
const texel = () => uniform(new THREE.Vector2());

export interface Light {
  /** linear colour, and beside it the distance of what is seen */
  target: THREE.WebGLRenderTarget;
  width: number;
  height: number;
}

export class Finish {
  private readonly lens = { tHdr: texture(), tDof: texture(), uDof: uniform(false) };
  private readonly blurSize = new Pass(BLUR_SIZE_FRAGMENT, {
    tHdr: this.lens.tHdr,
    tDist: texture(),
    uTexel: texel(),
    uFocus: uniform(1),
    uAperture: uniform(0),
    uMaxC: uniform(1),
  });
  private readonly blur = new Pass(BLUR_FRAGMENT, {
    tSrc: texture(),
    uTexel: texel(),
    uMaxC: uniform(1),
    uStepC: uniform(1.2),
  });
  private readonly bloomDown = new Pass(BLOOM_DOWN_FRAGMENT, {
    ...this.lens,
    tSrc: texture(),
    uTexel: texel(),
    uFirst: uniform(false),
  });
  private readonly bloomUp = new Pass(BLOOM_UP_FRAGMENT, {
    tSrc: texture(),
    tBase: texture(),
    uTexel: texel(),
    uSpread: uniform(0.6),
  });
  readonly composite = new Pass(COMPOSITE_FRAGMENT, {
    ...this.lens,
    tBloom: texture(),
    tStreak: texture(),
    uExposure: uniform(1),
    uBloom: uniform(0),
    uVeil: uniform(0),
    uVignette: uniform(0),
    uAspect: uniform(1),
    uWhite: uniform(new THREE.Vector3(1, 1, 1)),
    uGrain: uniform(0),
    uFringe: uniform(0),
    uStreak: uniform(0),
    uSeed: uniform(0),
    uRush: uniform(new THREE.Vector4()),
  });
  readonly passes: readonly Pass[] = [this.blurSize, this.blur, this.bloomDown, this.bloomUp, this.composite];

  private readonly sizes = lightTarget(1, 1);
  private readonly blurred = lightTarget(1, 1);
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];

  setSize(width: number, height: number): void {
    this.disposeBloom();
    const level = (i: number) => lightTarget(width >> i, height >> i);
    this.down = Array.from({ length: BLOOM_LEVELS }, (_, i) => level(i + 1));
    this.up = Array.from({ length: BLOOM_LEVELS - 1 }, (_, i) => level(i + 1));
  }

  /**
   * Every pass once, out of sight. The opening is not blurred, so what does that would else have its first draw in the
   * middle of the film.
   */
  rehearse(draw: PassRenderer): void {
    for (const pass of this.passes) draw.draw(pass, this.blurred);
  }

  /** Onto the canvas. seed: 0 to 1, another one for each frame of grain. */
  draw(draw: PassRenderer, light: Light, params: HoleParams, seed: number): void {
    this.lens.tHdr.value = light.target.textures[0];
    this.lens.uDof.value = params.aperture > PINHOLE;
    if (this.lens.uDof.value) this.focus(draw, light, params);
    this.lens.tDof.value = this.blurred.texture;

    const { uniforms } = this.composite;
    uniforms.tBloom.value = this.bloom(draw, light, params);
    uniforms.tStreak.value = this.down[STREAK_LEVEL].texture;
    uniforms.uExposure.value = params.exposure;
    uniforms.uBloom.value = params.bloom;
    uniforms.uVeil.value = params.shadowVeil;
    uniforms.uVignette.value = params.vignette;
    uniforms.uAspect.value = light.width / light.height;
    uniforms.uWhite.value.fromArray(params.white);
    uniforms.uGrain.value = params.grain;
    uniforms.uFringe.value = params.fringe;
    uniforms.uStreak.value = params.streak;
    uniforms.uSeed.value = seed;
    uniforms.uRush.value.set(params.rushCentre[0], params.rushCentre[1], params.rush, params.rushTaps);
    draw.draw(this.composite, null);
  }

  private focus(draw: PassRenderer, light: Light, params: HoleParams): void {
    const width = Math.max(1, Math.round(light.width * params.dofScale));
    const height = Math.max(1, Math.round(light.height * params.dofScale));
    if (this.sizes.width !== width || this.sizes.height !== height) {
      this.sizes.setSize(width, height);
      this.blurred.setSize(width, height);
    }
    const size = this.blurSize.uniforms;
    size.tDist.value = light.target.textures[1];
    size.uTexel.value.set(1 / width, 1 / height);
    size.uFocus.value = params.focus;
    size.uAperture.value = params.aperture * (height / APERTURE_LINES);
    size.uMaxC.value = params.maxBlur;
    draw.draw(this.blurSize, this.sizes);
    const blur = this.blur.uniforms;
    blur.tSrc.value = this.sizes.texture;
    blur.uTexel.value.set(1 / width, 1 / height);
    blur.uMaxC.value = params.maxBlur;
    blur.uStepC.value = params.dofStep;
    draw.draw(this.blur, this.blurred);
  }

  private bloom(draw: PassRenderer, light: Light, params: HoleParams): Texture {
    const down = this.bloomDown.uniforms;
    let from: { texture: Texture; width: number; height: number } = {
      texture: light.target.textures[0],
      width: light.width,
      height: light.height,
    };
    this.down.forEach((level, i) => {
      down.tSrc.value = from.texture;
      down.uTexel.value.set(1 / from.width, 1 / from.height);
      down.uFirst.value = i === 0;
      draw.draw(this.bloomDown, level);
      from = level;
    });
    const up = this.bloomUp.uniforms;
    for (let i = this.up.length - 1; i >= 0; i--) {
      const coarser = this.down[i + 1];
      up.tSrc.value = from.texture;
      up.tBase.value = this.down[i].texture;
      up.uTexel.value.set(1 / coarser.width, 1 / coarser.height);
      up.uSpread.value = params.bloomSpread;
      draw.draw(this.bloomUp, this.up[i]);
      from = this.up[i];
    }
    return from.texture;
  }

  private disposeBloom(): void {
    for (const target of [...this.down, ...this.up]) target.dispose();
  }

  dispose(): void {
    this.disposeBloom();
    this.sizes.dispose();
    this.blurred.dispose();
  }
}
