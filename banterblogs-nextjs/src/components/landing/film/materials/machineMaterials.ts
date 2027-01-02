import * as THREE from 'three';
import { isLamp, type ExtraKey, type LampKey, type MaterialKey, type SurfaceKey, type TipKey } from './keys';
import { metal, uniformsForMachine, type MetalMaterial, type MetalOptions, type SharedUniforms } from './metal';
import { TITLE_SHARE } from './lettering';
import { patchShader } from './metalShader';
import { FORGE_SURFACES, LAMPS } from './recipes';

// One machine's surfaces. Every machine wears the same recipes, but has its
// own instances, because it has its own heat, its own window light and its own
// bearing on the hole.

export type MaterialOf<Key extends MaterialKey> = Key extends LampKey
  ? THREE.MeshBasicMaterial
  : Key extends TipKey
    ? THREE.ShaderMaterial
    : MetalMaterial;

/** The atlas the reports' lettering is drawn into. */
export interface LetteringAtlas {
  columns: number;
  rows: number;
}

export interface MachineMaterials {
  /** shared by all of this machine's metals; the noise, the time and the tier are the film's */
  readonly uniforms: SharedUniforms;
  /** a surface by name, made on first use */
  surface<Key extends MaterialKey>(key: Key): MaterialOf<Key>;
  /** a surface of this machine only, from then on under `key`; call it before taking the parts that use it */
  addSurface(key: SurfaceKey | ExtraKey, options: MetalOptions, environment?: number): MetalMaterial;
  /** anything a rig makes for itself and wants freed with the machine */
  own<T extends { dispose(): void }>(thing: T): T;
  /**
   * bearing on the hole (radians round the orbit), position and size: where reflections come from. nod: how far the sky
   * they come from is turned towards the viewer
   */
  place(bearing: number, position: THREE.Vector3, radius: number, nod?: number): void;
  /** 0 to 1 on top of light(): a machine that is still tiny or fading would otherwise be a handful of loose dashes */
  dim(level: number): void;
  light(windows: number, glow: number): void;
  heat(power: number): void;
  /** how much of the sky all metal reflects */
  reflect(environment: number): void;
  /** a soft shadow lying on a plate at someone's feet */
  plateShadow(): THREE.MeshBasicMaterial;
  /**
   * lettering cut into the plates, one atlas cell for each instance, from the instanced attribute `cell`. The instanced
   * attribute `lit` makes one plate's brighter: 0 is as it is, below 0 darker
   */
  lettering(map: THREE.Texture | null, atlas: LetteringAtlas): THREE.MeshStandardMaterial;
}

/** The share of the sky a surface reflects unless it says otherwise. */
export const ENVIRONMENT = 1.35;

/** Adds the heavy metals of recipes.ts to one machine's set. */
export function addForgeSurfaces(materials: MachineMaterials): MachineMaterials {
  materials.addSurface('forged', FORGE_SURFACES.forged);
  materials.addSurface('machined', FORGE_SURFACES.machined);
  materials.addSurface('ceramic', FORGE_SURFACES.ceramic);
  materials.addSurface('deck', FORGE_SURFACES.deck);
  return materials;
}

const TIP_VERTEX = /* glsl */ `
varying vec3 c, n, v;
void main() {
  vec4 p = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
  n = normalize( normalMatrix * mat3( instanceMatrix ) * normal );
  v = - p.xyz;
  c = instanceColor;
  gl_Position = projectionMatrix * p;
}`;
const TIP_FRAGMENT = /* glsl */ `
varying vec3 c, n, v;
void main() {
  float f = max( 0.0, dot( normalize( n ), normalize( v ) ) );
  gl_FragColor = vec4( c * ( 0.12 + 1.15 * f * f * f ), 1.0 );
}`;

/** The set the page draws with. `recipe` and `environment` come from createMaterials(). */
export class SurfaceSet implements MachineMaterials {
  readonly uniforms: SharedUniforms;
  private readonly metals = new Map<MaterialKey, MetalMaterial>();
  private readonly lamps = new Map<LampKey, THREE.MeshBasicMaterial>();
  private readonly owned: { dispose(): void }[] = [];
  private readonly bearing = new THREE.Euler();
  private readonly dials = { windows: 1, glow: 1 };
  private tip: THREE.ShaderMaterial | null = null;
  private dimmed = 1;

  constructor(
    shared: SharedUniforms,
    private readonly recipe: (key: SurfaceKey) => MetalOptions,
    private readonly environment: () => THREE.Texture,
  ) {
    this.uniforms = uniformsForMachine(shared);
  }

  surface<Key extends MaterialKey>(key: Key): MaterialOf<Key>;
  surface(key: MaterialKey): THREE.Material {
    if (isLamp(key)) return this.lamp(key);
    if (key === 'tip') {
      return (this.tip ??= this.own(
        new THREE.ShaderMaterial({ vertexShader: TIP_VERTEX, fragmentShader: TIP_FRAGMENT }),
      ));
    }
    // an extra surface that its rig did not add has no recipe, and recipe() says so
    return this.metals.get(key) ?? this.makeMetal(key, this.recipe(key as SurfaceKey), ENVIRONMENT);
  }

  addSurface(key: SurfaceKey | ExtraKey, options: MetalOptions, environment = ENVIRONMENT): MetalMaterial {
    // three.js draws solid things in the order their materials were made, and where two edges meet the first one shows:
    // a machine's steel comes before what its rig adds
    this.surface('steel');
    return this.makeMetal(key, options, environment);
  }

  private makeMetal(key: MaterialKey, options: MetalOptions, environment: number): MetalMaterial {
    const material = this.own(metal(options, this.uniforms));
    material.envMap = this.environment();
    material.envMapRotation = this.bearing;
    material.envMapIntensity = environment;
    this.metals.set(key, material);
    return material;
  }

  own<T extends { dispose(): void }>(thing: T): T {
    this.owned.push(thing);
    return thing;
  }

  place(bearing: number, position: THREE.Vector3, radius: number, nod = 0): void {
    this.bearing.set(nod, bearing, 0);
    this.uniforms.kRig.value.set(position.x, position.y, position.z, radius);
  }

  dim(level: number): void {
    this.dimmed = level;
  }

  light(windows: number, glow: number): void {
    this.dials.windows = windows * this.dimmed;
    this.dials.glow = glow * this.dimmed;
    this.uniforms.kWinPower.value = this.dials.windows;
    for (const [key, lamp] of this.lamps) this.setLamp(key, lamp);
  }

  heat(power: number): void {
    this.uniforms.kPower.value = power;
  }

  reflect(environment: number): void {
    for (const material of this.metals.values()) material.envMapIntensity = environment;
  }

  plateShadow(): THREE.MeshBasicMaterial {
    // it takes light away and leaves the coverage alone
    return this.own(
      new THREE.MeshBasicMaterial({
        map: this.own(plateShadowTexture()),
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.ZeroFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
  }

  lettering(map: THREE.Texture | null, atlas: LetteringAtlas): THREE.MeshStandardMaterial {
    if (map) this.own(map);
    const material = this.own(letteringMaterial(map, atlas, this.uniforms));
    material.envMap = this.environment();
    material.envMapRotation = this.bearing;
    return material;
  }

  dispose(): void {
    for (const thing of this.owned) thing.dispose();
  }

  private lamp(key: LampKey): THREE.MeshBasicMaterial {
    const known = this.lamps.get(key);
    if (known) return known;
    const made = this.own(new THREE.MeshBasicMaterial());
    this.lamps.set(key, made);
    this.setLamp(key, made);
    return made;
  }

  private setLamp(key: LampKey, lamp: THREE.MeshBasicMaterial): void {
    const { color, dial } = LAMPS[key];
    lamp.color.setRGB(...color).multiplyScalar(this.dials[dial]);
  }
}

/** Darkest at the feet, wider and fainter away from them. */
function plateShadowTexture(): THREE.DataTexture {
  const WIDTH = 32;
  const HEIGHT = 64;
  const DARKEST = 0.92;
  const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const v = (y + 0.5) / HEIGHT;
      const u = (((x + 0.5) / WIDTH - 0.5) * 2) / (0.42 + 0.5 * v);
      const shade = Math.max(0, 1 - u * u) ** 1.5 * (1 - v) ** 1.3 * Math.min(1, v * 14);
      pixels[(y * WIDTH + x) * 4 + 3] = 255 * shade * DARKEST;
    }
  }
  const texture = new THREE.DataTexture(pixels, WIDTH, HEIGHT);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** How much more light lettering gives off on a plate that is fully lit. */
const LETTERS_LIT = 1.5;
/**
 * A plate goes without its title where the letters would be lower than this, in pixels of the picture, and has all of it
 * from the other on: smaller, it is no writing but a smear. Letters that lean count for less. The number above it stays.
 */
const READS_FROM = [4.9, 5.15] as const;
/** Where the solid world is no finer than the picture, the lettering is read this many levels sharper. */
const SHARPER = 0.7;

/**
 * How much of its title a plate shows. Of places in clip space: the middle of the title, one further along its line, and
 * one lower by the height of a letter. pixels: from there to pixels of the picture.
 */
export const TITLE_AT = /* glsl */ `
float titleAt(vec4 middle, vec4 along, vec4 down, vec2 pixels) {
  vec2 from = middle.xy / middle.w;
  vec2 line = normalize((along.xy / along.w - from) * pixels), letter = (down.xy / down.w - from) * pixels;
  float high = line.x * letter.y - line.y * letter.x;
  return smoothstep(${READS_FROM[0].toFixed(2)}, ${READS_FROM[1].toFixed(2)}, high * high / length(letter));
}`;

function letteringMaterial(
  map: THREE.Texture | null,
  { columns, rows }: LetteringAtlas,
  { kPicture }: SharedUniforms,
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: 0xe9d3bb,
    roughness: 0.42,
    metalness: 0.55,
    transparent: true,
    depthWrite: false,
    alphaMap: map,
    polygonOffset: true,
    polygonOffsetFactor: -0.2,
    polygonOffsetUnits: -2,
    emissive: 0xffb584,
    emissiveIntensity: 0.16,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.kPicture = kPicture;
    const withCell = patchShader(
      shader.vertexShader,
      '#include <common>',
      '#include <common>\nattribute vec2 cell;\nattribute float lit;\nvarying float vLit;\nvarying float vTitle;\nuniform vec2 kPicture;' + TITLE_AT,
    );
    shader.vertexShader = patchShader(
      withCell,
      '#include <uv_vertex>',
      `#include <uv_vertex>
vLit = lit;
vAlphaMapUv = ( cell + vec2( uv.x, 1.0 - uv.y ) ) / vec2( ${columns}.0, ${rows}.0 );
vAlphaMapUv.y = 1.0 - vAlphaMapUv.y;
{
  mat4 at = projectionMatrix * modelViewMatrix * instanceMatrix;
  float side = position.x / ( uv.x - 0.5 );
  vec4 middle = at * vec4( 0.0, position.y, ${(TITLE_SHARE.middle - 0.5).toFixed(4)} * side, 1.0 );
  vec4 along = middle + at[ 0 ] * side * 0.1;
  vec4 down = middle + at[ 2 ] * side * ${TITLE_SHARE.height.toFixed(5)};
  vec2 pixels = vec2( projectionMatrix[ 1 ][ 1 ] / projectionMatrix[ 0 ][ 0 ], 1.0 ) * kPicture.x * 0.5;
  vTitle = middle.w > 0.0 ? titleAt( middle, along, down, pixels ) : 0.0;
}`,
    );
    const withLit = patchShader(shader.fragmentShader, '#include <common>', '#include <common>\nvarying float vLit;\nvarying float vTitle;\nuniform vec2 kPicture;');
    const withTitles = patchShader(
      withLit,
      '#include <alphamap_fragment>',
      `diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv, ${SHARPER.toFixed(2)} * ( min( kPicture.y, 2.0 ) - 2.0 ) ).g;
if ( fract( ( 1.0 - vAlphaMapUv.y ) * ${rows}.0 ) > ${TITLE_SHARE.from.toFixed(4)} ) diffuseColor.a *= vTitle;`,
    );
    shader.fragmentShader = patchShader(
      withTitles,
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
diffuseColor.rgb *= 1.0 + min( vLit, 0.0 );
totalEmissiveRadiance *= vLit < 0.0 ? 1.0 + vLit : 1.0 + vLit * ${LETTERS_LIT.toFixed(2)};`,
    );
  };
  material.customProgramCacheKey = () => `plate lettering ${columns} x ${rows}`;
  return material;
}
