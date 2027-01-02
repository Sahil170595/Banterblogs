import * as THREE from 'three';
import type { Rig } from '../kit';
import { isInstanced, isMesh } from '../kit';
import { Darkroom } from './darkroom';
import { prepare, withStandIn } from './firstDraw';
import { LightRig } from './lightRig';
import { createLinks } from './links';
import type { ProgramQueue } from './programQueue';

// The solid world: machines, the archive, their lights and the targets they
// are drawn to. It decides nothing about when; the film does.

const { max, min, round, sqrt } = Math;

/** Samples of every pixel of the solid world. */
const SAMPLES = { high: 4, low: 2 };
/** While the archive stands there is time for this many: its plates end in lines that are thinner than a pixel. */
const SAMPLES_AT_REST = 4;
/**
 * It is drawn up to twice as fine as the picture, each way, as long as that is no more than so many pixels: thin edges
 * need it most where the picture itself has few.
 */
const FINEST = 2;
const SOLID_PIXELS = 5.2e6;
/** Side of a photograph in pixels, and its samples: it is taken once, so it can have them all. */
const PHOTOGRAPH = { high: 1024, low: 768, samples: 4 };
/** A target so small that drawing to it costs nothing but what has to be made for it. */
const THUMBNAIL = 8;

/** three.js's own record of a material. */
interface MaterialRecord {
  /** the one it was last compiled for, or drew with */
  currentProgram?: object;
}

export class Stage {
  readonly scene = new THREE.Scene();
  readonly machines = new THREE.Group();
  readonly hall = new THREE.Group();
  readonly links = createLinks();
  readonly lights: LightRig;
  /** the solid world as the camera sees it */
  main: THREE.WebGLRenderTarget;

  private calm: THREE.WebGLRenderTarget | null = null;
  private readonly photographs: THREE.WebGLRenderTarget[] = [];
  private readonly darkroom: Darkroom;
  private readonly thumbnail: THREE.WebGLRenderTarget;
  private readonly rehearsalCamera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
  /** what meshes were compiled for, and those of them that have drawn */
  private readonly programs = new WeakMap<THREE.Mesh, readonly object[]>();
  private readonly drawn = new WeakSet<object>();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly high: boolean,
  ) {
    const { scene, machines, hall } = this;
    scene.add(machines, hall);
    hall.visible = false;
    this.main = this.target(1, 1);
    this.lights = new LightRig(scene, high);
    this.darkroom = new Darkroom(renderer, high);
    this.thumbnail = this.target(THUMBNAIL, THUMBNAIL);
    machines.add(this.links.mesh);
  }

  /* ---- targets */

  private target(width: number, height: number, samples = this.high ? SAMPLES.high : SAMPLES.low): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples,
      depthTexture: new THREE.DepthTexture(width, height, THREE.FloatType),
    });
  }

  /** Resizing a multisampled target with a depth texture leaves attachments of two sizes, so a new size is a new target. */
  private refit(target: THREE.WebGLRenderTarget, width: number, height: number): THREE.WebGLRenderTarget {
    if (target.width === width && target.height === height) return target;
    dropTarget(target);
    return this.target(width, height);
  }

  /** width and height of the picture in pixels. finer: whether the solid world may be drawn finer than that. */
  resize(width: number, height: number, finer: boolean): void {
    const fineness = this.high && finer ? max(1, min(FINEST, sqrt(SOLID_PIXELS / (width * height)))) : 1;
    const before = this.main;
    this.main = this.refit(this.main, round(width * fineness), round(height * fineness));
    if (this.main !== before) this.dropCalm();
  }

  /** What to draw to while the picture stands. It is made when that first happens: many a reader never gets to the archive. */
  get atRest(): THREE.WebGLRenderTarget {
    if (this.high) return this.main;
    return (this.calm ??= this.target(this.main.width, this.main.height, SAMPLES_AT_REST));
  }

  private dropCalm(): void {
    if (this.calm) dropTarget(this.calm);
    this.calm = null;
  }

  /** Makes its target on the GPU now, instead of when an act first draws to it. */
  settle(): void {
    this.renderer.initRenderTarget(this.main);
  }

  /* ---- drawing */

  /** Which of the two worlds is there. */
  show(world: 'machines' | 'hall'): void {
    this.machines.visible = world === 'machines';
    this.hall.visible = world === 'hall';
  }

  draw(target: THREE.WebGLRenderTarget, camera: THREE.Camera, what: THREE.Object3D = this.scene): void {
    this.renderer.setRenderTarget(target);
    this.renderer.setClearColor(0, 0);
    this.renderer.clear();
    this.renderer.render(what, camera);
    this.renderer.setRenderTarget(null);
  }

  /** Pixels across a photograph. */
  get photographSide(): number {
    return this.high ? PHOTOGRAPH.high : PHOTOGRAPH.low;
  }

  /**
   * A picture of what is on stage that is kept, with copies of it at half the size, a quarter and so on. Its alpha says
   * how much of a pixel is covered.
   */
  photograph(camera: THREE.Camera): THREE.Texture {
    const { renderer, photographSide: side } = this;
    // what it is drawn to takes about six times the memory of what is kept
    const drawn = this.target(side, side, PHOTOGRAPH.samples);
    const kept = new THREE.WebGLRenderTarget(side, side, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    this.photographs.push(kept);
    this.draw(drawn, camera);
    renderer.initRenderTarget(kept);
    renderer.copyTextureToTexture(drawn.texture, kept.texture);
    dropTarget(drawn);
    return kept.texture;
  }

  /* ---- what the machines reflect */

  get environmentShape(): THREE.Texture {
    return this.darkroom.environmentShape;
  }
  get environment(): () => THREE.Texture {
    return this.darkroom.environment;
  }
  /** Compiles what they are taken with. */
  warmReflections(queue: ProgramQueue): Promise<void> {
    return this.darkroom.warm(queue);
  }
  takeReflections(...args: Parameters<Darkroom['takeReflections']>): Promise<void> {
    return this.darkroom.takeReflections(...args);
  }

  /* ---- getting things ready out of sight */

  /**
   * Compiles for the kind of target the solid world is drawn to. isLit: in the film's light, or in none, as where the
   * reflections are taken.
   */
  compile(mesh: THREE.Mesh, isLit = true): Promise<unknown> {
    const { renderer, scene, thumbnail, rehearsalCamera: camera } = this;
    renderer.setRenderTarget(thumbnail);
    const compiled = renderer.compileAsync(mesh, camera, isLit ? scene : undefined);
    renderer.setRenderTarget(null);
    const programs = [mesh.material].flat().flatMap((one) => (renderer.properties.get(one) as MaterialRecord).currentProgram ?? []);
    this.programs.set(mesh, programs);
    return compiled;
  }

  /** Whether this mesh was compiled for a program that never drew. */
  isNew(mesh: THREE.Mesh): boolean {
    return (this.programs.get(mesh) ?? []).some((program) => !this.drawn.has(program));
  }

  /** The first draw with what this mesh was compiled for (firstDraw.ts), into a thumbnail, in the same light. */
  drawFirst(mesh: THREE.Mesh, isLit = true): void {
    const { scene, machines, hall, thumbnail, rehearsalCamera: camera } = this;
    for (const program of this.programs.get(mesh) ?? []) this.drawn.add(program);
    withStandIn(mesh, (standIn) => {
      if (!isLit) {
        this.draw(thumbnail, camera, standIn);
        return;
      }
      const shown = [machines, hall].map((object) => ({ object, visible: object.visible }));
      machines.visible = hall.visible = false;
      scene.add(standIn);
      this.renderer.shadowMap.needsUpdate = true;
      try {
        this.lights.rehearse(() => this.draw(thumbnail, camera));
      } finally {
        scene.remove(standIn);
        for (const { object, visible } of shown) object.visible = visible;
      }
    });
  }

  /** Compiles for these meshes, and has each draw for the first time as soon as it can. */
  prepare(meshes: readonly THREE.Mesh[], queue: ProgramQueue, isLit = true): Promise<void> {
    return prepare(
      meshes.map((mesh) => ({
        compile: () => this.compile(mesh, isLit),
        draw: () => {
          // many of them share a program
          if (this.isNew(mesh)) this.drawFirst(mesh, isLit);
        },
      })),
      queue,
    );
  }

  /** Compiles what the reflections are taken with, and resolves with materials that must be kept until the film is loaded. */
  async warm(queue: ProgramQueue): Promise<THREE.Material[]> {
    const square = new THREE.PlaneGeometry(1, 1);
    const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    blank.needsUpdate = true;
    const walls = [
      new THREE.MeshBasicMaterial({ map: blank, side: THREE.DoubleSide, toneMapped: false }),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    ];
    const all = [...this.darkroom.filters, ...walls].map((material) => new THREE.Mesh(square, material));
    await this.prepare(all, queue, false);
    square.dispose();
    blank.dispose();
    return walls;
  }

  /**
   * Draws a few pieces of a machine into a thumbnail, shadow included: that makes their buffers and vertex arrays, and
   * uploads their textures. Everything is left as it was, and a machine that cannot be drawn is taken off again.
   */
  rehearse(rig: Rig, pieces: readonly THREE.Mesh[], inHall: boolean): void {
    const { machines, hall, rehearsalCamera: camera } = this;
    const group = inHall ? hall : machines;
    const others = [...machines.children, ...hall.children];
    const shown = [machines, hall, ...others].map((object) => ({ object, visible: object.visible }));
    for (const other of others) other.visible = false;
    machines.visible = hall.visible = true;
    const meshes: { mesh: THREE.Mesh; visible: boolean; frustumCulled: boolean }[] = [];
    const hidden: THREE.Object3D[] = [];
    rig.root.traverse((object) => {
      if (isMesh(object)) {
        meshes.push({ mesh: object, visible: object.visible, frustumCulled: object.frustumCulled });
        object.visible = pieces.includes(object);
        object.frustumCulled = false;
      } else if (!object.visible) {
        hidden.push(object);
        object.visible = true;
      }
    });
    if (rig.root.parent !== group) group.add(rig.root);
    camera.position.set(0, inHall ? 0 : 1, inHall ? 1 : rig.bounds * 3.2);
    camera.updateMatrixWorld();
    this.renderer.shadowMap.needsUpdate = true;
    try {
      this.lights.rehearse(() => this.draw(this.thumbnail, camera));
    } catch (error) {
      rig.root.removeFromParent();
      throw error;
    } finally {
      for (const { mesh, visible, frustumCulled } of meshes) Object.assign(mesh, { visible, frustumCulled });
      for (const object of hidden) object.visible = false;
      for (const { object, visible } of shown) object.visible = visible;
      if (!inHall) rig.root.visible = false;
    }
  }

  dispose(): void {
    this.darkroom.dispose();
    for (const target of [this.main, this.thumbnail, ...this.photographs]) dropTarget(target);
    this.dropCalm();
    this.lights.dispose();
    this.scene.traverse((object) => {
      if (isMesh(object)) object.geometry.dispose();
      if (isInstanced(object)) object.dispose();
    });
    this.links.mesh.material.dispose();
    this.renderer.shadowMap.needsUpdate = false;
  }
}

function dropTarget(target: THREE.WebGLRenderTarget): void {
  target.depthTexture?.dispose();
  target.dispose();
}
