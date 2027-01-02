import * as THREE from 'three';
import type { SystemId } from '@/lib/ecosystem';
import type { FilmCounts } from '../facts';
import { isLight, type MaterialKey } from '../materials/keys';
import type { MachineMaterials } from '../materials/machineMaterials';
import type { Assemblies } from './assembly';
import type { Detail } from './detail';
import { flagsOf, geometryFlagsOf, isInstanced, isMesh } from './flags';
import type { Parts } from './packed';

// A machine on the page: the meshes made from what the worker sent, and how
// they move. A machine is a module with two functions. build() models it in the
// worker; rig() stands it up, in the worker for its occlusion and on the page
// to be drawn.

export interface BuildContext {
  detail: Detail;
  counts: FilmCounts;
}
export interface RigExtras {
  counts: FilmCounts;
  /** the reports' lettering, once it is drawn; only the archive uses it */
  letters: THREE.Texture | null;
}
export interface MachineModule {
  build(context: BuildContext): Assemblies;
  rig(parts: Parts, materials: MachineMaterials, extras: RigExtras): Rig;
}

/** action: how far the machine has done its own thing, 0 to 1. time: seconds, for whatever never stops. */
export type Update = (action: number, time: number) => void;

export interface Pose {
  /** radius of the ball the machine fits in */
  bounds: number;
  /** the action its occlusion is worked out in; left out, it is 0 */
  rest?: number;
  /** it has see-through parts, which are laid over the gas behind them */
  veil?: boolean;
  /** a part of it travels outside its bounds */
  roams?: boolean;
  mirrors?: Mirrored;
}

/** Another machine that this one mirrors: the film photographs it as this one comes in, so its act has to be the earlier. */
export interface Mirrored {
  /** the other one */
  readonly id: SystemId;
  /** when: in the k of this machine's act, and in seconds of ambient time */
  readonly at: number;
  readonly time: number;
  /** puts the lens before the other one, as that stands then */
  aim(camera: THREE.PerspectiveCamera, other: THREE.Object3D): void;
  /** takes the photograph */
  show(photograph: THREE.Texture): void;
}

/** What the film sees of a machine. */
export interface Rig extends Readonly<Pose> {
  readonly id: string;
  readonly root: THREE.Group;
  readonly materials: MachineMaterials;
  /** groups that are left out when the machine is far off */
  readonly fine: readonly THREE.Object3D[];
  /** its shadow changes with time alone, so it has to be drawn again */
  readonly moving: boolean;
  readonly update: Update;
  /** leaves out the parts that would be a few pixels in the line-up */
  dropCrumbs(drop: boolean): void;
  /** draws the coarse version (farIndex.ts), or the full one again */
  drawFar(far: boolean): void;
}

/** One group of a machine: a mesh for every material it is made of, named after the material. */
export class PartGroup<Mesh extends THREE.Mesh = THREE.Mesh> extends THREE.Group {
  constructor(readonly meshes: readonly Mesh[]) {
    super();
    for (const mesh of meshes) this.add(mesh);
  }

  mesh(material: MaterialKey): Mesh {
    const found = this.meshes.find(({ name }) => name === material);
    if (!found) throw new Error(`no part made of ${material} in this group`);
    return found;
  }

  /** the only mesh of a group made of one material */
  get only(): Mesh {
    if (this.meshes.length !== 1) throw new Error(`expected one material in this group, found ${this.meshes.length}`);
    return this.meshes[0];
  }
}

/** Many copies of a group, one draw call for each material. */
export class CopiesGroup extends PartGroup<THREE.InstancedMesh> {
  setMatrixAt(index: number, matrix: THREE.Matrix4): void {
    for (const mesh of this.meshes) {
      mesh.setMatrixAt(index, matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

export interface TakeOptions {
  parent?: THREE.Object3D;
  /** too thin or too mobile for occlusion that is worked out once */
  noOcclusion?: boolean;
}

/** Below this share of its machine's size a part is left out of the line-up. */
const CRUMB = 0.0455;
/** A part with more copies than this is a feature, however small one of them is. */
const FEW_COPIES = 40;
/** Seen however small they are: lights, and white parts. */
const ALWAYS_SEEN = ['lamp', 'tip', 'seam', 'ember', 'ceramic'];
/** What crumbs are moved to: the camera never looks at this layer. */
const HIDDEN_LAYER = 1;

/** Built by a rig() function: take the groups, then finish() with the update function. */
export class Machine implements Rig {
  readonly root = new THREE.Group();
  readonly fine: THREE.Object3D[] = [];
  bounds = 0;
  rest?: number;
  veil = false;
  roams = false;
  mirrors?: Mirrored;
  moving = false;
  update: Update = () => {};

  private bare = false;
  private crumbs: THREE.Object3D[] | null = null;
  private isFar = false;
  private ranged: THREE.BufferGeometry[] | null = null;

  constructor(
    readonly id: string,
    private readonly parts: Parts,
    readonly materials: MachineMaterials,
  ) {
    this.root.name = id;
  }

  /**
   * Where the film has put the machine: 'aside' before it is on stage (its occlusion is worked out, or it is drawn once
   * off screen, and all of it has to show), 'act' at full size in its own act, 'lineUp' small among the others.
   */
  get place(): 'aside' | 'act' | 'lineUp' {
    if (!this.root.parent) return 'aside';
    return this.root.scale.x === 1 ? 'act' : 'lineUp';
  }

  /** The meshes of one group. Groups named fine* are left out when the machine is far away. */
  take(name: string, options: TakeOptions = {}): PartGroup {
    const group = new PartGroup(
      this.partsOf(name).map(([material, geometry]) =>
        named(material, new THREE.Mesh(geometry, this.materials.surface(material))),
      ),
    );
    return this.attach(name, group, options);
  }

  /** `count` copies of one group; place each with setMatrixAt. */
  takeCopies(name: string, count: number, options: TakeOptions = {}): CopiesGroup {
    const group = new CopiesGroup(
      this.partsOf(name).map(([material, geometry]) => {
        const mesh = named(material, new THREE.InstancedMesh(geometry, this.materials.surface(material), count));
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        return mesh;
      }),
    );
    return this.attach(name, group, options);
  }

  /** The last call of a rig(): everything is taken, and this is how it moves. */
  finish({ update, ...pose }: Pose & { update: Update }): this {
    Object.assign(this, pose);
    this.update = update;
    update(0, 0);
    return this;
  }

  dropCrumbs(drop: boolean): void {
    if (drop === this.bare) return;
    this.bare = drop;
    this.crumbs ??= this.findCrumbs();
    for (const crumb of this.crumbs) crumb.layers.set(drop ? HIDDEN_LAYER : 0);
  }

  drawFar(far: boolean): void {
    if (far === this.isFar) return;
    this.isFar = far;
    this.ranged ??= this.findRanged();
    for (const geometry of this.ranged) {
      const { full = 0 } = geometryFlagsOf(geometry);
      if (far) geometry.setDrawRange(full, (geometry.index?.count ?? 0) - full);
      else geometry.setDrawRange(0, full);
    }
  }

  private partsOf(name: string) {
    const parts = this.parts[name];
    if (!parts) throw new Error(`${this.id}: build() makes no group "${name}"`);
    return parts;
  }

  private attach<G extends PartGroup>(name: string, group: G, { parent = this.root, noOcclusion }: TakeOptions): G {
    parent.add(group);
    if (name.startsWith('fine')) this.fine.push(group);
    for (const mesh of group.meshes) {
      const flags = flagsOf(mesh);
      if (isLight(mesh.name)) {
        mesh.castShadow = mesh.receiveShadow = false;
        flags.noOcclusion = true;
      }
      if (noOcclusion) flags.noOcclusion = true;
      flags.castsShadow = mesh.castShadow;
    }
    return group;
  }

  private findCrumbs(): THREE.Object3D[] {
    const crumbs: THREE.Object3D[] = [];
    this.root.traverse((object) => {
      if (!isMesh(object) || ALWAYS_SEEN.includes(object.name) || !geometryFlagsOf(object.geometry).full) return;
      if (isInstanced(object) && object.count > FEW_COPIES) return;
      const { geometry } = object;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      if (geometry.boundingSphere && geometry.boundingSphere.radius < CRUMB * this.bounds) crumbs.push(object);
    });
    return crumbs;
  }

  private findRanged(): THREE.BufferGeometry[] {
    const ranged = new Set<THREE.BufferGeometry>();
    this.root.traverse((object) => {
      if (isMesh(object) && geometryFlagsOf(object.geometry).full) ranged.add(object.geometry);
    });
    return [...ranged];
  }
}

/** Solid parts cast and receive shadows; see-through ones do neither. */
function named<M extends THREE.Mesh<THREE.BufferGeometry, THREE.Material>>(material: MaterialKey, mesh: M): M {
  mesh.name = material;
  mesh.castShadow = mesh.receiveShadow = !mesh.material.transparent;
  return mesh;
}
