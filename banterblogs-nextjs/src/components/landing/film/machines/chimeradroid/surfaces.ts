import * as THREE from 'three';
import type { MachineMaterials } from '../../materials/machineMaterials';
import { PRESETS } from '../../materials/metal';
import { SEE_THROUGH } from '../../materials/seeThrough';
import { boardMap } from './boardMap';
import { CANS, HEIGHT, WIDTH } from './common';

/** Pixels across the board's relief map, by tier. */
const BOARD_PIXELS = { high: 820, low: 460 };
/** How strongly glass tints what is behind it, and the share of the sky it mirrors. */
const SMOKE = 0.1;
const GLASS_ENVIRONMENT = 0.5;
/** The brightest a reflection in the glass gets: the key light mirrored in it is a sheen, and never hides the screen. */
const GLASS_CEILING = 0.22;

/** The rail under the handset is wide, flat and lit from the front: the blotches of worn steel look like smudges on it. */
const CLEAN = { roughVar: 0.08, dirt: 0.25, tone: 0.05 };

/** What the handset wears besides the film's own surfaces. Call it before taking any parts. */
export function addSurfaces(materials: MachineMaterials): void {
  const lite = materials.uniforms.kLite.value;
  const tracks = materials.own(boardMap([WIDTH, HEIGHT], CANS, lite ? BOARD_PIXELS.low : BOARD_PIXELS.high));
  // clear glass: reflections over a faint smoke tint, and no wear, which shows on it as grey patches
  const glass = materials.addSurface(
    'pane',
    {
      color: 0x030303,
      metalness: 0,
      roughness: 0.06,
      wear: 0,
      dirt: 0,
      bump: 0,
      pit: 0,
      roughVar: 0.02,
      tone: 0,
    },
    GLASS_ENVIRONMENT,
  );
  Object.assign(glass, SEE_THROUGH, { opacity: SMOKE });
  const { y: glow } = materials.uniforms.kMax.value;
  Object.assign(glass.dials, { kMax: { value: new THREE.Vector2(GLASS_CEILING, glow) } });
  const { dials: steel } = materials.surface('steel');
  steel.kRoughVar.value = CLEAN.roughVar;
  steel.kDirt.value = CLEAN.dirt;
  steel.kTone.value = CLEAN.tone;
  materials.addSurface('graphite', {
    color: 0x222326,
    metalness: 0.86,
    roughness: 0.38,
    wear: 0.42,
    wearColor: 0x9c9184,
    wearRough: 0.26,
    dirt: 0.25,
    roughVar: 0.26,
    bump: 0.02,
    pit: 0.02,
    scale: 1.7,
    tone: 0.2,
  });
  materials.addSurface('ceramic', { ...PRESETS.ceramic, color: 0x3a3531, roughness: 0.26, dirt: 0.3, scale: 1.4 });
  materials.addSurface('chip', {
    color: 0x8a6a4c,
    metalness: 0,
    roughness: 0.5,
    wear: 0,
    dirt: 0.2,
    tone: 0.5,
    bump: 0,
    pit: 0,
    scale: 2,
  });
  materials.addSurface('circuit', {
    color: 0x2a1d15,
    metalness: 0.45,
    roughness: 0.36,
    wear: 0,
    dirt: 0.12,
    bump: 0,
    pit: 0,
    roughVar: 0.12,
    tone: 0.1,
    relief: tracks,
    reliefStrength: 0.8,
    panel: 3.2,
    ceramic: 1,
    ceramicColor: 0xd98d46,
    scale: 1.5,
  });
}
