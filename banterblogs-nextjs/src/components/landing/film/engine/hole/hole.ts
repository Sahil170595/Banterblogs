import * as THREE from 'three';
import type { FilmTier } from '../../types';
import { Galaxy, type Placed } from '../galaxy/galaxy';
import type { Round } from '../galaxy/orbits';
import type { ProgramQueue } from '../programQueue';
import { Finish } from './finish';
import { Pass, PassRenderer, pairTarget, uniform } from './passes';
import { DEFAULTS, QUALITY, type HoleParams } from './quality';
import { RESOLVE_FRAGMENT } from './shaders/resolve';

// The picture of the film. trace() makes the light of one frame: the Milky Way with the black hole in its middle
// (../galaxy), and what is solid before it. finish() makes the picture of that. The caller moves `params` between
// frames.

/** Distance between the four taps that read the solid world, in pixels of the picture. */
const SCENE_TAP = 0.7;

type Texture = THREE.Texture | null;

export interface HoleFrame {
  /** seconds */
  time: number;
  /** the clock of the stars and the gas, if it is another */
  round?: Round;
  /** where the lens is in the Milky Way */
  sky: Placed;
  /** the solid world as this camera sees it */
  scene?: { target: THREE.WebGLRenderTarget } | null;
}

export class Hole {
  readonly params: HoleParams;

  private readonly draw: PassRenderer;
  private readonly finishing = new Finish();
  private readonly galaxy: Galaxy;
  private readonly light = pairTarget();
  private readonly resolvePass;
  private width = 0;
  private height = 0;
  /** the pixels that were asked for last */
  private asked = { width: 1, height: 1 };

  constructor(renderer: THREE.WebGLRenderer, tier: FilmTier) {
    this.params = { ...DEFAULTS, ...QUALITY[tier] };
    /** what the galaxy reads too: the camera, and the solid world before it */
    const shared = {
      uCamToWorld: uniform(new THREE.Matrix4()),
      // of the projection matrix, and radians across a pixel of the picture (shaders/common.ts)
      uProj: uniform(new THREE.Vector4()),
      uPix: uniform(1e-3),
      uScene: uniform(false),
      tScene: uniform<Texture>(null),
      tSceneDepth: uniform<Texture>(null),
      uDepthP: uniform(new THREE.Vector4()),
      uScenePx: uniform(new THREE.Vector2()),
    };
    this.galaxy = new Galaxy(renderer, tier === 'high', shared);
    this.resolvePass = new Pass(RESOLVE_FRAGMENT, {
      ...shared,
      ...this.galaxy.sky,
      uBg: uniform(new THREE.Vector3()),
      uSharpAt: uniform(1),
    });
    this.draw = new PassRenderer(renderer, this.resolvePass);
  }

  /** Pixels of the picture from the next frame on. The canvas may have more: finish() draws over all of it. */
  resize(width: number, height: number): void {
    this.asked = { width, height };
  }

  /** The light of one frame, in linear colour. finish() makes the picture of it. */
  trace(camera: THREE.PerspectiveCamera, { time, round, sky: placed, scene }: HoleFrame): void {
    this.draw.run(() => {
      this.fit();
      this.setCamera(camera);
      this.setSolid(scene);
      const { params, resolvePass, galaxy, light, width, height } = this;
      const frame = { camera, placed, width, height, time, round, glow: params.glow };
      galaxy.march(this.draw, frame);
      resolvePass.uniforms.uSharpAt.value = params.focus;
      resolvePass.uniforms.uBg.value.fromArray(params.background);
      this.draw.draw(resolvePass, light);
      galaxy.drawStars(light, frame);
    });
  }

  /** Lens, shutter, bloom, tone and grain, onto the canvas. seed: 0 to 1, another one for each frame of grain. */
  finish(seed = 0): void {
    this.draw.run(() => {
      const light = { target: this.light, width: this.width, height: this.height };
      this.finishing.draw(this.draw, light, this.params, seed);
    });
  }

  /** Compiles what the first picture needs, without holding the page, and resolves when the galaxy is worked out too. */
  async warm(queue: ProgramQueue): Promise<void> {
    const { draw: drawer, finishing, galaxy, resolvePass, light } = this;
    galaxy.settle();
    await Promise.all([
      galaxy.warm(queue, drawer, light),
      queue
        .send(() => drawer.compile(resolvePass, light))
        // The driver compiles a pass with two outputs once more at its first draw, which takes up to half a second.
        .then(() => queue.draw(() => drawer.run(() => drawer.draw(resolvePass, light)))),
      Promise.all(
        finishing.passes.map((pass) => queue.send(() => drawer.compile(pass, pass === finishing.composite ? null : light))),
      ).then(() => queue.draw(() => drawer.run(() => finishing.rehearse(drawer)))),
    ]);
  }

  /** Compiles what draws the sky once the lens leaves. It does not before the first machine is in, and that waits for this. */
  warmAway(queue: ProgramQueue): Promise<void> {
    return this.galaxy.warmAway(queue, this.draw);
  }

  /** And what draws it about the core of the galaxy, which only the acts there wait for (readiness.ts). */
  warmCore(queue: ProgramQueue, settle: () => Promise<void>): Promise<void> {
    return this.galaxy.warmCore(queue, this.draw, settle);
  }

  dispose(): void {
    this.light.dispose();
    this.finishing.dispose();
    this.galaxy.dispose();
    for (const { material } of [this.resolvePass, ...this.finishing.passes]) material.dispose();
    this.draw.dispose();
  }

  /** Everything is as large as the picture. */
  private fit(): void {
    const { width, height } = this.asked;
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.light.setSize(width, height);
    this.finishing.setSize(width, height);
  }

  private setCamera(camera: THREE.PerspectiveCamera): void {
    camera.updateMatrixWorld();
    const { uCamToWorld, uProj, uPix, uDepthP } = this.resolvePass.uniforms;
    const projection = camera.projectionMatrix.elements;
    const { near, far } = camera;
    uCamToWorld.value.copy(camera.matrixWorld);
    uProj.value.set(projection[0], projection[5], projection[8], projection[9]);
    uPix.value = 2 / (projection[5] * this.height);
    uDepthP.value.set(near * far, near - far, far, 0);
  }

  private setSolid(scene: HoleFrame['scene']): void {
    const { uScene, uScenePx, tScene, tSceneDepth } = this.resolvePass.uniforms;
    uScene.value = !!scene;
    uScenePx.value.set(SCENE_TAP / this.width, SCENE_TAP / this.height);
    if (!scene) return;
    tScene.value = scene.target.texture;
    tSceneDepth.value = scene.target.depthTexture;
  }
}
