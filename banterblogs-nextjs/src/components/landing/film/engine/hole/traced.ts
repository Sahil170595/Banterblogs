import * as THREE from 'three';
import type { ProgramQueue } from '../programQueue';
import { GALAXY_HALF, GalaxyMaps, heightsFor } from './galaxy';
import { Pass, PassRenderer, lightTarget, uniform } from './passes';
import { BACKED_FRAGMENT, TRACE_FRAGMENT } from './shaders/trace';
import { StarField } from './starField';

// A spiral galaxy seen from its outside, which the machines reflect and nothing else shows. Only the darkroom makes one,
// while the film loads, and lets it go when the pictures are taken.

/** heights that a ray is read at, at most */
const HEIGHTS = { high: 64, low: 32 };
/** how its axis stands */
const AXIS = new THREE.Vector3(-0.3, 0.8, 0.5).normalize();
/** It is brighter than anything the film shows, or metal would be dull. */
const GAIN = 1.4194;
const SKY = { band: 0.03, ground: new THREE.Vector3(0.002, 0.0029, 0.0047) };
/** the seconds of ambient time it is taken at */
const TAKEN_AT = 7;

type Texture = THREE.Texture | null;

export class TracedGalaxy {
  private readonly maps: GalaxyMaps;
  private readonly trace;
  private readonly backed;
  private readonly stars: StarField;
  private readonly draw: PassRenderer;
  private readonly gas = lightTarget(1, 1);
  /** pixels of the picture for a length of one, one away */
  private readonly uPx = uniform(1);

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly high: boolean,
  ) {
    this.maps = new GalaxyMaps(high);
    const { arms, space, noise } = this.maps;
    const camera = { uCamToWorld: uniform(new THREE.Matrix4()), uProj: uniform(new THREE.Vector4()), uPix: uniform(1e-3) };
    const across = new THREE.Vector3(1, 0, 0).addScaledVector(AXIS, -AXIS.x).normalize();
    const stands = { uN: uniform(AXIS), uX: uniform(across), uZ: uniform(new THREE.Vector3().crossVectors(across, AXIS)) };
    const uHalf = uniform(GALAXY_HALF);
    const uTime = uniform(TAKEN_AT);
    this.trace = new Pass(TRACE_FRAGMENT, {
      ...camera,
      ...stands,
      uHalf,
      uTime,
      uCam: uniform(new THREE.Vector3()),
      uGain: uniform(GAIN),
      uSteps: uniform(1),
      tArms: arms,
      tSpace: space,
    });
    const tGas = uniform<Texture>(this.gas.texture);
    this.backed = new Pass(BACKED_FRAGMENT, { ...camera, tGas, tNoise: noise, uBg: uniform(SKY.ground), uBand: uniform(SKY.band) });
    this.draw = new PassRenderer(renderer, this.trace);
    this.stars = new StarField(high, { ...stands, uHalf, uTime, tArms: arms, tGas, uPx: this.uPx });
  }

  /**
   * Compiles all it is made with, and has the driver finish each program with a draw that costs nothing: capture() is
   * called while the film runs, and what is not ready then holds the page.
   */
  async warm({ send, draw }: ProgramQueue): Promise<void> {
    const { draw: drawer, maps, stars, trace, backed } = this;
    const any = lightTarget(1, 1);
    const passes = [...maps.passes, trace, backed];
    const few = stars.sample();
    try {
      await Promise.all([
        ...passes.map((pass) => send(() => drawer.compile(pass, any))),
        send(() => drawer.compileScene(stars.scene, any)),
      ]);
      await draw(() =>
        drawer.run(() => {
          for (const pass of passes) drawer.draw(pass, any);
          this.renderer.render(few, new THREE.Camera());
        }),
      );
    } finally {
      few.geometry.dispose();
      any.dispose();
    }
  }

  /** What this camera sees of it, in linear colour, in a target that is the caller's to dispose of. */
  capture(camera: THREE.PerspectiveCamera, pixels: number): THREE.WebGLRenderTarget {
    const target = lightTarget(pixels, pixels);
    this.draw.run(() => {
      this.maps.make(this.draw);
      this.gas.setSize(pixels, pixels);
      this.look(camera, pixels);
      this.draw.draw(this.trace, this.gas);
      this.draw.draw(this.backed, target);
      this.renderer.render(this.stars.scene, camera);
    });
    return target;
  }

  private look(camera: THREE.PerspectiveCamera, pixels: number): void {
    const { uCamToWorld, uProj, uPix, uCam, uSteps } = this.trace.uniforms;
    const projection = camera.projectionMatrix.elements;
    uCamToWorld.value.copy(camera.matrixWorld);
    uProj.value.set(projection[0], projection[5], projection[8], projection[9]);
    uPix.value = 2 / (projection[5] * pixels);
    uCam.value.setFromMatrixPosition(camera.matrixWorld);
    uSteps.value = heightsFor(this.high ? HEIGHTS.high : HEIGHTS.low, uCam.value, AXIS, uPix.value);
    this.uPx.value = 1 / uPix.value;
  }

  dispose(): void {
    this.gas.dispose();
    this.maps.dispose();
    this.stars.dispose();
    for (const { material } of [this.trace, this.backed]) material.dispose();
    this.draw.dispose();
  }
}
