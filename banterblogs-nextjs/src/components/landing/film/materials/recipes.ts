import * as THREE from 'three';
import type { ExtraKey, LampKey, SurfaceKey } from './keys';
import { PRESETS, type MetalOptions } from './metal';

// The film's surfaces: the one place that says what things are made of. To add
// one, add its key to keys.ts and a line here.

/** The panel maps the worker makes (panels.ts), as textures. */
export interface PanelTextures {
  hull: THREE.Texture;
  hullWindows: THREE.Texture;
  dark: THREE.Texture;
  darkWindows: THREE.Texture;
  page: THREE.Texture;
}

export const recipes = (maps: PanelTextures): Record<SurfaceKey, MetalOptions> => ({
  hull: {
    color: 0x5d5852,
    metalness: 0.82,
    roughness: 0.44,
    wear: 0.42,
    wearColor: 0xa79c8e,
    wearRough: 0.3,
    dirt: 0.62,
    dirtColor: 0x0c0908,
    roughVar: 0.5,
    bump: 0.07,
    pit: 0.05,
    scale: 0.62,
    tone: 0.34,
    relief: maps.hull,
    reliefStrength: 0.8,
    panel: 0.9,
    ceramic: 0.85,
    windows: maps.hullWindows,
    windowPower: 2.4,
  },
  dark: {
    color: 0x26272b,
    metalness: 0.85,
    roughness: 0.42,
    wear: 0.4,
    wearColor: 0x7f776c,
    wearRough: 0.32,
    dirt: 0.5,
    roughVar: 0.46,
    bump: 0.06,
    pit: 0.04,
    scale: 0.7,
    tone: 0.34,
    relief: maps.dark,
    reliefStrength: 0.9,
    panel: 1.1,
    ceramic: 0,
    windows: maps.darkWindows,
    windowPower: 2.6,
  },
  steel: { color: 0x9a948c, metalness: 1, roughness: 0.34, wear: 0, dirt: 0.55, brush: 0.4, roughVar: 0.34, tone: 0.2 },
  copper: { ...PRESETS.copper, color: 0xd07c4c, roughness: 0.34 },
  black: { ...PRESETS.rubber, color: 0x101012, roughness: 0.5 },
  glassy: { color: 0x050506, metalness: 0, roughness: 0.06, wear: 0, dirt: 0, bump: 0, pit: 0, roughVar: 0.04 },
  ember: { ...PRESETS.ember, glow: 11, glowT: 2350, crust: 0.7, scale: 1.5 },
  dish: {
    color: 0x8f867a,
    metalness: 0.6,
    roughness: 0.4,
    wear: 0.4,
    wearColor: 0xc3b7a6,
    dirt: 0.5,
    dirtColor: 0x14100d,
    brush: 0.12,
    bump: 0.03,
    pit: 0.02,
    roughVar: 0.36,
    tone: 0.2,
    side: THREE.DoubleSide,
  },
  page: {
    color: 0x5f5850,
    metalness: 0.75,
    roughness: 0.5,
    wear: 0.6,
    wearColor: 0xd9a477,
    dirt: 0.5,
    relief: maps.page,
    reliefStrength: 1.2,
    panel: 0.6,
    scale: 1,
  },
  // plain armour: large and clean, no panel lines and no windows
  plate: {
    color: 0x54524f,
    metalness: 0.95,
    roughness: 0.48,
    wear: 0.3,
    wearColor: 0x8d857a,
    wearRough: 0.36,
    dirt: 0.5,
    dirtColor: 0x0c0a09,
    scale: 0.5,
    roughVar: 0.2,
    bump: 0.02,
    pit: 0,
    tone: 0.2,
  },
  // the archive's plates: honed flat, or a low light on them looks like hammered tin
  slab: {
    color: 0x1d1e22,
    metalness: 1,
    roughness: 0.42,
    wear: 0.16,
    wearColor: 0x8b8378,
    dirt: 0.3,
    scale: 0.8,
    brush: 0.05,
    roughVar: 0.14,
    bump: 0.012,
    pit: 0,
    tone: 0.08,
  },
});

/** Lights that are drawn, not lit: linear colour, and which of a machine's dials drives it. */
export const LAMPS: Record<LampKey, { color: readonly [number, number, number]; dial: 'windows' | 'glow' }> = {
  lamp: { color: [1.9, 1.08, 0.46], dial: 'windows' },
  seam: { color: [3.0, 0.72, 0.12], dial: 'glow' },
};

type ForgeKey = Extract<ExtraKey, 'forged' | 'machined' | 'ceramic' | 'deck'>;

/** What the first three machines wear besides: heavy metal without a panel map, so that nothing repeats. */
export const FORGE_SURFACES: Record<ForgeKey, MetalOptions> = {
  forged: {
    color: 0x26272a,
    metalness: 0.9,
    roughness: 0.46,
    bump: 0.12,
    pit: 0.08,
    roughVar: 0.42,
    wear: 0.42,
    wearColor: 0x8f8a84,
    wearRough: 0.3,
    dirt: 0.5,
    dirtColor: 0x0a0909,
    scale: 1.2,
    tone: 0.3,
  },
  machined: {
    color: 0x85868a,
    metalness: 1,
    roughness: 0.3,
    wear: 0,
    dirt: 0.5,
    dirtColor: 0x0c0a09,
    brush: 0.14,
    bump: 0.02,
    pit: 0.01,
    roughVar: 0.26,
    tone: 0.14,
  },
  ceramic: {
    color: 0xb4b0a8,
    metalness: 0,
    roughness: 0.46,
    wear: 0,
    dirt: 0.85,
    dirtColor: 0x1c1815,
    bump: 0.05,
    pit: 0.03,
    roughVar: 0.2,
    tone: 0.22,
    scale: 1.1,
  },
  deck: {
    color: 0x303032,
    metalness: 0.7,
    roughness: 0.58,
    wear: 0.62,
    wearColor: 0x807b74,
    wearRough: 0.4,
    dirt: 0.7,
    dirtColor: 0x0c0a09,
    bump: 0.1,
    pit: 0.12,
    roughVar: 0.4,
    tone: 0.3,
    scale: 1.3,
  },
};
