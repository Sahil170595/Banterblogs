import * as THREE from 'three';
import { NOISE_SIZE, type NoiseMaps } from '../kit/noise';
import { metalFragmentShader, metalVertexShader } from './metalShader';

// The one kind of surface everything solid in the film is made of: three's
// standard material under a layer of wear, dirt, brushing, panels and heat.

type Uniform<T> = THREE.IUniform<T>;

/** Uniforms that all metal of one film shares. */
export interface SharedUniforms {
  kNoise: Uniform<THREE.DataTexture>;
  kSlope: Uniform<THREE.DataTexture>;
  /** drops the finest noise, for integrated graphics */
  kLite: Uniform<boolean>;
  /** the point heat comes from, and the distances at which it is full and gone */
  kCore: Uniform<THREE.Vector3>;
  kCoreRange: Uniform<THREE.Vector2>;
  /** scales every glow, and every lit window */
  kPower: Uniform<number>;
  kWinPower: Uniform<number>;
  /** the share of the light that falls on this machine, 1 unless it stands back from the others; over 1 it stands out */
  kStage: Uniform<number>;
  /** how far from where it is the hole's light stands for this machine, in the world, and how dark the side is that looks away from it, 0 to 1 */
  kHole: Uniform<THREE.Vector4>;
  /** how far it is sunk into the dust before it, 0 to 1 */
  kDust: Uniform<number>;
  /** the ball the environment is reflected from inside: centre and radius */
  kRig: Uniform<THREE.Vector4>;
  /** radius of point lights, of spot lights, and half the angle of the key and the rim (radians) */
  kLightRadius: Uniform<THREE.Vector3>;
  kTime: Uniform<number>;
  /** of what only ever goes one way (engine/onward.ts) */
  kClock: Uniform<THREE.Vector3>;
  kAOAmount: Uniform<number>;
  /** the least half width of a thin bar, as a share of its distance from the lens */
  kPixel: Uniform<number>;
  /** how high the picture is in pixels, as far as they help to read, and how many to one the solid world has, each way */
  kPicture: Uniform<THREE.Vector2>;
  /** the brightest reflected and emitted light */
  kMax: Uniform<THREE.Vector2>;
}

const NOWHERE_HOT = new THREE.Vector3(0, 1e4, 0);

function tiling(data: Uint8Array): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, NOISE_SIZE, NOISE_SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** What a machine has for itself: its heat, its windows and the ball it reflects. */
const machineUniforms = () => ({
  kCore: { value: NOWHERE_HOT.clone() },
  kPower: { value: 1 },
  kWinPower: { value: 1 },
  kStage: { value: 1 },
  kHole: { value: new THREE.Vector4(0, 0, 0, 0) },
  kDust: { value: 0 },
  kRig: { value: new THREE.Vector4(0, 0, 0, 9) },
});

export const createSharedUniforms = ({ noise, slope }: NoiseMaps, lite: boolean): SharedUniforms => ({
  ...machineUniforms(),
  kNoise: { value: tiling(noise) },
  kSlope: { value: tiling(slope) },
  kLite: { value: lite },
  kCoreRange: { value: new THREE.Vector2(0.01, 0.02) },
  kLightRadius: { value: new THREE.Vector3(1.4, 0.8, 0.42) },
  kTime: { value: 0 },
  kClock: { value: new THREE.Vector3() },
  kAOAmount: { value: 1 },
  kPixel: { value: 0 },
  kPicture: { value: new THREE.Vector2(1, 1) },
  kMax: { value: new THREE.Vector2(2.4, 9) },
});

/** One machine's uniforms: its own dials on top of the film's shared ones. */
export const uniformsForMachine = (shared: SharedUniforms): SharedUniforms => ({ ...shared, ...machineUniforms() });

export interface MetalOptions {
  color?: number;
  metalness?: number;
  roughness?: number;
  /** repeats of the noise to a unit of surface */
  scale?: number;
  /** bare metal on worn edges, 0 to about 1.3 */
  wear?: number;
  wearColor?: number;
  wearRough?: number;
  /** grime in crevices, 0 to 1 */
  dirt?: number;
  dirtColor?: number;
  /** how much the roughness varies */
  roughVar?: number;
  bump?: number;
  pit?: number;
  /** brushed along u, 0 to 1 */
  brush?: number;
  /** temper colours where it is hot */
  tint?: number;
  /** incandescence where it is hot, and its temperature in kelvin */
  glow?: number;
  glowT?: number;
  /** a cooled crust over the glow, 0 to 1 */
  crust?: number;
  /** heat that spreads from kCore */
  radial?: number;
  /** how much lighter or darker one part is than the next */
  tone?: number;
  side?: THREE.Side;
  /** a panel map: see panels.ts */
  relief?: THREE.Texture;
  reliefStrength?: number;
  /** how strongly panels differ in tone, and how many of the pale ones are ceramic */
  panel?: number;
  ceramic?: number;
  ceramicColor?: number;
  /** lit windows, and their brightness */
  windows?: THREE.Texture;
  windowPower?: number;
}

const DEFAULTS = {
  color: 0x3a3d42,
  metalness: 1,
  roughness: 0.42,
  scale: 0.9,
  wear: 0.5,
  wearColor: 0x8d8880,
  wearRough: 0.28,
  dirt: 0.5,
  dirtColor: 0x0d0b0a,
  roughVar: 0.3,
  bump: 0.12,
  pit: 0.05,
  brush: 0,
  tint: 0,
  glow: 0,
  glowT: 2100,
  crust: 0,
  radial: 0,
  tone: 0.16,
  side: THREE.FrontSide,
  reliefStrength: 1,
  panel: 0,
  ceramic: 0,
  ceramicColor: 0xb8ad9e,
  windowPower: 1,
} satisfies Omit<Resolved, 'relief' | 'windows'>;

/** Starting points for surfaces that are not bare steel. */
export const PRESETS = {
  // machined and brushed: any dents or clouds in it, and it is suede
  copper: {
    color: 0xd98a5f,
    roughness: 0.3,
    wear: 0,
    dirt: 0.6,
    dirtColor: 0x1c0d07,
    brush: 0.32,
    bump: 0.03,
    pit: 0.01,
    roughVar: 0.12,
    tone: 0.2,
  },
  ceramic: {
    color: 0xcfc6b8,
    metalness: 0,
    roughness: 0.38,
    wear: 0,
    dirt: 0.7,
    dirtColor: 0x2a211b,
    bump: 0.05,
    pit: 0.03,
    roughVar: 0.2,
  },
  rubber: {
    color: 0x0b0b0c,
    metalness: 0,
    roughness: 0.62,
    wear: 0,
    dirt: 0.25,
    dirtColor: 0x24211e,
    bump: 0.05,
    pit: 0.12,
  },
  ember: {
    color: 0x17100d,
    metalness: 0.2,
    roughness: 0.8,
    wear: 0,
    dirt: 0,
    bump: 0.7,
    pit: 0.35,
    glow: 9,
    glowT: 2300,
    crust: 0.85,
    scale: 1.4,
  },
} satisfies Record<string, MetalOptions>;

/** A metal's own uniforms: a rig may turn any of them while the film runs. */
export interface MetalDials {
  kScale: Uniform<number>;
  kWear: Uniform<number>;
  kWearRough: Uniform<number>;
  kDirt: Uniform<number>;
  kRoughVar: Uniform<number>;
  kBump: Uniform<number>;
  kPit: Uniform<number>;
  kBrush: Uniform<number>;
  kTint: Uniform<number>;
  kGlow: Uniform<number>;
  kGlowT: Uniform<number>;
  kTone: Uniform<number>;
  kCrust: Uniform<number>;
  kRadial: Uniform<number>;
  kWearColor: Uniform<THREE.Color>;
  kDirtColor: Uniform<THREE.Color>;
  kRelief?: Uniform<THREE.Texture>;
  /** one over the map's size, and the strength of its normals */
  kReliefS?: Uniform<THREE.Vector3>;
  kPanel?: Uniform<number>;
  kCeramic?: Uniform<THREE.Vector4>;
  kWin?: Uniform<THREE.Texture>;
  kWinK?: Uniform<number>;
}
export type MetalMaterial = THREE.MeshStandardMaterial & { readonly dials: MetalDials };

/** The size in units of the surface a panel map covers; panelTexture() records it. */
const mapSize = (map: THREE.Texture): readonly [number, number] => map.userData.size ?? [1, 1];

/** Options with every number filled in. */
type Resolved = MetalOptions & Required<Omit<MetalOptions, 'relief' | 'windows'>>;

function dialsOf(o: Resolved): MetalDials {
  const dials: MetalDials = {
    kScale: { value: o.scale },
    kWear: { value: o.wear },
    kWearRough: { value: o.wearRough },
    kDirt: { value: o.dirt },
    kRoughVar: { value: o.roughVar },
    kBump: { value: o.bump },
    kPit: { value: o.pit },
    kBrush: { value: o.brush },
    kTint: { value: o.tint },
    kGlow: { value: o.glow },
    kGlowT: { value: o.glowT },
    kTone: { value: o.tone },
    kCrust: { value: o.crust },
    kRadial: { value: o.radial },
    kWearColor: { value: new THREE.Color(o.wearColor) },
    kDirtColor: { value: new THREE.Color(o.dirtColor) },
  };
  if (o.relief) {
    const [width, height] = mapSize(o.relief);
    const { r, g, b } = new THREE.Color(o.ceramicColor);
    dials.kRelief = { value: o.relief };
    dials.kReliefS = { value: new THREE.Vector3(1 / width, 1 / height, o.reliefStrength) };
    dials.kPanel = { value: o.panel };
    dials.kCeramic = { value: new THREE.Vector4(r, g, b, o.ceramic) };
  }
  if (o.windows) {
    dials.kWin = { value: o.windows };
    dials.kWinK = { value: o.windowPower };
  }
  return dials;
}

export function metal(options: MetalOptions, uniforms: SharedUniforms): MetalMaterial {
  const o: Resolved = { ...DEFAULTS, ...options };
  const standard = new THREE.MeshStandardMaterial({
    color: o.color,
    metalness: o.metalness,
    roughness: o.roughness,
    side: o.side,
  });
  const material: MetalMaterial = Object.assign(standard, { dials: dialsOf(o) });
  const features = {
    KIT_LITE: uniforms.kLite.value,
    KIT_RELIEF: Boolean(o.relief),
    KIT_BRUSH: o.brush > 0,
    KIT_WIN: Boolean(o.windows),
  };
  for (const [name, on] of Object.entries(features)) if (on) material.defines = { ...material.defines, [name]: '' };
  // every metal with the same features runs the same program
  const key = `metal ${Object.values(features).map(Number).join('')}`;
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, material.dials);
    shader.vertexShader = metalVertexShader(shader.vertexShader);
    shader.fragmentShader = metalFragmentShader(shader.fragmentShader);
  };
  return material;
}

/** The panel map a metal wears, for a rig that wants the same panels on a surface of its own. */
export function reliefOf({ dials }: MetalMaterial): THREE.Texture {
  if (!dials.kRelief) throw new Error('materials: this surface has no panel map');
  return dials.kRelief.value;
}
