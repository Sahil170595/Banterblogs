import * as THREE from 'three';
import { NOISE_SIZE } from '../kit/noise';
import type { MachineMaterials } from './machineMaterials';
import { SurfaceSet } from './machineMaterials';
import { createSharedUniforms, type SharedUniforms } from './metal';

// Materials for standing a machine up where nothing is drawn: in the worker,
// for its occlusion. A rig cannot tell them from the real ones.

const blank = (pixels: number) => new Uint8Array(pixels * 4);

let shared: SharedUniforms | null = null;

export function standInMaterials(): MachineMaterials {
  shared ??= createSharedUniforms({ noise: blank(NOISE_SIZE ** 2), slope: blank(NOISE_SIZE ** 2) }, true);
  const relief = new THREE.DataTexture(blank(1), 1, 1);
  const sky = new THREE.Texture();
  return new SurfaceSet(
    shared,
    () => ({ relief }),
    () => sky,
  );
}
