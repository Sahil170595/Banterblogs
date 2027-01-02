import * as THREE from 'three';
import { wholeCorners } from '../firstDraw';
import { FULL_SCREEN } from './shaders/common';

// Drawing with one triangle over a whole target, which is how the sky and the picture are made.

export type Uniforms = Record<string, THREE.IUniform>;
export const uniform = <T>(value: T): THREE.IUniform<T> => ({ value });

/** A target for light: half floats and no depth. */
export const lightTarget = (width: number, height: number, options: THREE.RenderTargetOptions = {}) =>
  new THREE.WebGLRenderTarget(Math.max(width | 0, 1), Math.max(height | 0, 1), {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    ...options,
  });

/** Colour, and in a second texture a number for each pixel, which is read as it is. */
export function pairTarget(): THREE.WebGLRenderTarget {
  const target = lightTarget(1, 1, { count: 2 });
  const numbers = target.textures[1];
  numbers.format = THREE.RedFormat;
  numbers.minFilter = numbers.magFilter = THREE.NearestFilter;
  return target;
}

/** One full-screen shader with its uniforms. */
export class Pass<U extends Uniforms = Uniforms> {
  readonly material: THREE.RawShaderMaterial;

  constructor(
    fragmentShader: string,
    readonly uniforms: U,
  ) {
    this.material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULL_SCREEN,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
  }
}

export class PassRenderer {
  private readonly camera = new THREE.Camera();
  private readonly geometry = new THREE.BufferGeometry().setAttribute('position', wholeCorners());
  private readonly triangle: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    first: Pass,
  ) {
    this.triangle = this.triangleOf(first);
  }

  /** target null is the canvas. */
  draw({ material }: Pass, target: THREE.WebGLRenderTarget | null): void {
    this.triangle.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.triangle, this.camera);
  }

  /** Into one slice of a block. */
  drawSlice({ material }: Pass, target: THREE.WebGL3DRenderTarget, slice: number): void {
    this.triangle.material = material;
    this.renderer.setRenderTarget(target, slice);
    this.renderer.render(this.triangle, this.camera);
  }

  /** Runs passes that each fill their target, and leaves the renderer as it was. */
  run(work: () => void): void {
    const target = this.renderer.getRenderTarget();
    const { autoClear } = this.renderer;
    this.renderer.autoClear = false;
    try {
      work();
    } finally {
      this.renderer.setRenderTarget(target);
      this.renderer.autoClear = autoClear;
    }
  }

  /** Resolves once the driver has compiled it. A program belongs to the kind of target it draws to. */
  compile(pass: Pass, target: THREE.WebGLRenderTarget | null): Promise<unknown> {
    const scene = new THREE.Scene();
    scene.add(this.triangleOf(pass));
    return this.compileScene(scene, target);
  }

  /** The same of everything in a scene. */
  compileScene(scene: THREE.Scene, target: THREE.WebGLRenderTarget | null): Promise<unknown> {
    this.renderer.setRenderTarget(target);
    const compiled = this.renderer.compileAsync(scene, this.camera);
    this.renderer.setRenderTarget(null);
    return compiled;
  }

  dispose(): void {
    this.geometry.dispose();
  }

  private triangleOf({ material }: Pass) {
    const triangle = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(this.geometry, material);
    triangle.frustumCulled = false;
    return triangle;
  }
}
