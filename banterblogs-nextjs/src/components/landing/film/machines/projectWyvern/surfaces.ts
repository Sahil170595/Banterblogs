import * as THREE from 'three';
import type { MachineMaterials } from '../../materials/machineMaterials';
import { PRESETS, reliefOf } from '../../materials/metal';

/** How much finer the hull's panels are on the craft. */
const FINER_PANELS = 1.7;

/** What the craft and its pad wear besides the film's own surfaces. Call it before taking any parts. */
export function addSurfaces(materials: MachineMaterials): void {
  // the film's own hull panels, finer and quieter, and without the lit windows
  const skin = materials.addSurface('skin', {
    color: 0x47423c,
    metalness: 0.85,
    roughness: 0.4,
    wear: 0.4,
    wearColor: 0xa79c8e,
    wearRough: 0.28,
    dirt: 0.5,
    dirtColor: 0x0c0908,
    roughVar: 0.4,
    bump: 0.03,
    pit: 0.02,
    scale: 0.9,
    tone: 0.2,
    relief: reliefOf(materials.surface('hull')),
    reliefStrength: 0.5,
    panel: 0.4,
  });
  skin.dials.kReliefS?.value.multiply(new THREE.Vector3(FINER_PANELS, FINER_PANELS, 1));
  materials.addSurface('graphite', {
    color: 0x1f2023,
    metalness: 0.86,
    roughness: 0.42,
    wear: 0.42,
    wearColor: 0x8d8378,
    wearRough: 0.3,
    dirt: 0.35,
    roughVar: 0.34,
    bump: 0.03,
    pit: 0.02,
    scale: 1.1,
    tone: 0.24,
  });
  materials.addSurface('deck', {
    color: 0x2b2a29,
    metalness: 0.94,
    roughness: 0.3,
    wear: 0.34,
    wearColor: 0x9a8f82,
    wearRough: 0.3,
    dirt: 0.75,
    dirtColor: 0x0b0908,
    roughVar: 0.62,
    bump: 0.05,
    pit: 0.05,
    scale: 0.42,
    tone: 0.3,
  });
  materials.addSurface('ceramic', {
    ...PRESETS.ceramic,
    color: 0xa69b8b,
    roughness: 0.42,
    dirt: 0.6,
    wear: 0.12,
    wearColor: 0x4c453e,
    scale: 0.9,
  });
  materials.addSurface('paint', {
    ...PRESETS.ceramic,
    color: 0x857a6b,
    roughness: 0.6,
    dirt: 1.3,
    dirtColor: 0x2b251f,
    scale: 1.6,
  });
}
