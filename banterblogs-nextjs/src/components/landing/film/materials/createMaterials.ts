import * as THREE from 'three';
import type { NoiseMaps } from '../kit/noise';
import type { PageMap, PanelMap } from '../kit/panels';
import type { SurfaceKey } from './keys';
import { SurfaceSet, type MachineMaterials } from './machineMaterials';
import { createSharedUniforms, type SharedUniforms } from './metal';
import { recipes, type PanelTextures } from './recipes';

/** Pixels the worker made. */
export interface SurfaceMaps {
  noise: NoiseMaps;
  hull: PanelMap;
  dark: PanelMap;
  page: PageMap;
}

export interface MaterialsOptions {
  maps: SurfaceMaps;
  /** drops the finest noise, for integrated graphics */
  lite: boolean;
  /** the sky, as reflections see it. Read whenever a surface is made, so capture it first */
  environment: () => THREE.Texture;
}

export interface FilmMaterials {
  readonly shared: SharedUniforms;
  /** a machine's own surfaces */
  createSet(): MachineMaterials;
  dispose(): void;
}

/** `size`: how many units of surface one repeat covers. */
function panelTexture(
  data: Uint8Array,
  width: number,
  height: number,
  size?: readonly [number, number],
): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, width, height);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  texture.userData = { size };
  return texture;
}

const panelTextures = ({ hull, dark, page }: SurfaceMaps): PanelTextures => ({
  hull: panelTexture(hull.relief, hull.res, hull.res, [hull.size, hull.size]),
  hullWindows: panelTexture(hull.windows, hull.res, hull.res),
  dark: panelTexture(dark.relief, dark.res, dark.res, [dark.size, dark.size]),
  darkWindows: panelTexture(dark.windows, dark.res, dark.res),
  page: panelTexture(page.relief, ...page.res, [1, 1]),
});

export function createMaterials({ maps, lite, environment }: MaterialsOptions): FilmMaterials {
  const shared = createSharedUniforms(maps.noise, lite);
  const panels = panelTextures(maps);
  const surfaces = recipes(panels);
  const recipe = (key: SurfaceKey) => {
    if (!surfaces[key]) throw new Error(`materials: no surface named "${key}", and its rig did not add one`);
    return surfaces[key];
  };
  const textures: THREE.Texture[] = [shared.kNoise.value, shared.kSlope.value, ...Object.values(panels)];
  const sets: SurfaceSet[] = [];
  return {
    shared,
    createSet() {
      const set = new SurfaceSet(shared, recipe, environment);
      sets.push(set);
      return set;
    },
    dispose() {
      for (const set of sets) set.dispose();
      for (const texture of textures) texture.dispose();
    },
  };
}
