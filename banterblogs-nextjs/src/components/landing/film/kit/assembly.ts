import * as THREE from 'three';
import type { MaterialKey } from '../materials/keys';
import type { KitGeometry } from './geometry';
import { merge, type MergeOptions } from './merge';

/** A part in up to three materials (see city()). */
export interface PartSet {
  body: KitGeometry | null;
  metal: KitGeometry | null;
  dark: KitGeometry | null;
}

export interface AddOptions extends MergeOptions {
  /** what the metal and the dark pieces of a PartSet are made of, if not of the body's material */
  metal?: MaterialKey;
  dark?: MaterialKey;
}

// golden ratio steps: neighbours in the list get seeds far apart
const SEED_STEP = 0.618034;

/** Collects parts by material: one merged mesh for each, however many parts. */
export class Assembly {
  private readonly parts = new Map<MaterialKey, [THREE.BufferGeometry, THREE.Matrix4 | undefined, MergeOptions][]>();
  private count = 0;

  add(
    part: THREE.BufferGeometry | PartSet | null,
    material: MaterialKey,
    matrix?: THREE.Matrix4,
    options: AddOptions = {},
  ): this {
    if (!part) return this;
    if (!(part instanceof THREE.BufferGeometry)) {
      this.add(part.body, material, matrix, options);
      this.add(part.metal, options.metal ?? material, matrix, options);
      return this.add(part.dark, options.dark ?? material, matrix, options);
    }
    const seed = (this.count++ * SEED_STEP) % 1;
    const { heat, uv = [seed * 7.31, (seed * 13.7) % 5] } = options;
    const list = this.parts.get(material) ?? [];
    this.parts.set(material, list);
    list.push([part, matrix, { seed: options.seed ?? seed, uv, heat }]);
    return this;
  }

  addAll(part: THREE.BufferGeometry | PartSet | null, material: MaterialKey, matrices: readonly THREE.Matrix4[]): this {
    for (const matrix of matrices) this.add(part, material, matrix);
    return this;
  }

  /** One geometry for each material. */
  geometries(): [MaterialKey, KitGeometry][] {
    return [...this.parts].map(([material, parts]) => [material, merge(parts)]);
  }
}

/** What build() returns: a machine's geometry by group. A group moves as one, or is drawn many times. */
export type Assemblies<Group extends string = string> = Readonly<Record<Group, Assembly>>;

export const assemblies = <Group extends string>(...groups: readonly Group[]): Assemblies<Group> =>
  Object.fromEntries(groups.map((group) => [group, new Assembly()])) as Record<Group, Assembly>;
