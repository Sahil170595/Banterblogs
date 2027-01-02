import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CLOUDS } from '../galaxy/shaders/clouds';
import { designFragment } from '../galaxy/shaders/maps';
import { GRAIN_FRAME } from '../galaxy/shaders/space';
import { CORE, LensFlight } from '../lensFlight';
import { CameraPath } from '../path';
import { Glsl } from './runGlsl';

const LAPTOP = 1440 / 900;
/** up to here there is dust before the core, and here the hole begins to show and there is none (u) */
const [VEILED, CLEAR] = [9.28, 9.34];
/** the camera of the far side takes over long after that */
const FAR_SIDE = 12.6;
/** two sheets turned by less than this against each other would be torn along one line, in radians */
const ALIKE = 0.15;
/** by so much the band of the galaxy rises to the right there, and an edge that is this near to upright looks cut */
const BAND_RISES = THREE.MathUtils.degToRad(14);
const UPRIGHT = THREE.MathUtils.degToRad(20);
/** so thick, light does not come through; and so thin, nobody sees it */
const [THICK, NONE] = [1, 0.01];
/** straight at the core, and well beside it, as the sine of the angle */
const [AHEAD, BESIDE] = [0, 1.6];

/** the numbers of one of the lists in the text of a shader */
function numbers(name: string): number[] {
  const [, list] = CLOUDS.match(new RegExp(`${name}\\[\\d\\] = float\\[\\d\\]\\(([^)]*)\\)`)) ?? [];
  if (!list) throw new Error(`no ${name}`);
  return list.split(',').map(Number);
}
/** The dust at a place in the plane of the galaxy, where the grain of the large clouds is this much, and that of all finer ones that much. */
function dust(way: number, aside: number, large = 0, fine = 0, block = 2): number {
  const grain = `uniform vec2 uGrains; const vec4 even = vec4(0.);
    vec4 grainAt(vec3 p, float size, float wide) { return vec4(0., 0., 0., size > 1. ? uGrains.x : uGrains.y); }`;
  return new Glsl(`${grain}${CLOUDS}`, { uGrains: [large, fine] }).call('dustAt', [0, 0, 0], block, 0.5, way, aside, 1e-3) as number;
}

describe('the dust before the core', () => {
  it('gives way before the lens gets into it, or it would be a brown smear over all of the picture', () => {
    expect(dust(1.4, AHEAD)).toBeGreaterThan(THICK);
    expect(dust(0.4, AHEAD)).toBeLessThan(NONE);
    const nearer = Array.from({ length: 21 }, (_, i) => dust(1.4 - 0.05 * i, AHEAD));
    expect(nearer).toEqual([...nearer].sort((a, b) => b - a));
  });

  it('goes past beside the lens as it is', () => {
    expect(dust(0.5, BESIDE)).toBeGreaterThan(THICK);
  });

  it('has no crumbs of its own where there is no cloud', () => {
    expect(dust(3, AHEAD, 0, 0.3)).toBeGreaterThan(THICK);
    expect(dust(3, AHEAD, -0.3, 0.3)).toBe(0);
  });

  it('is not torn along the same line on any two sheets', () => {
    const turned = numbers('TURNED');
    turned.forEach((one, i) =>
      turned.slice(i + 1).forEach((other) => expect(Math.abs(Math.sin(one - other))).toBeGreaterThan(Math.sin(ALIKE))),
    );
  });

  it('has no upright edges: the sides of its cells are slanted on every sheet', () => {
    const [columns] = GRAIN_FRAME.match(/(?<=mat3\()[^)]*/) ?? [];
    const skew = new THREE.Matrix3().fromArray((columns ?? '').split(',').map(Number)).transpose();
    for (const turned of numbers('TURNED')) {
      for (const axis of [0, 1, 2]) {
        // the way out of a side, in space. The lens looks along x there: what is to the left of it is to the left in the picture.
        const out = new THREE.Vector3().fromArray(skew.elements, 3 * axis).applyAxisAngle(new THREE.Vector3(1, 0, 0), -turned);
        const side = Math.atan2(out.z, -out.y) + BAND_RISES;
        expect(Math.abs(Math.sin(side)), `turned by ${turned}, axis ${axis}`).toBeGreaterThan(Math.sin(UPRIGHT));
      }
    }
  });

  it('comes nearer before it gives way where its grain is finer', () => {
    expect(dust(0.6, AHEAD, 0, 0, 0.5)).toBeGreaterThan(THICK);
    expect(dust(0.1, AHEAD, 0, 0, 0.5)).toBeLessThan(NONE);
  });

  it('stands before the core until the hole begins to show in that, and not a moment longer', () => {
    const path = new CameraPath();
    path.layout(LAPTOP);
    const flight = new LensFlight();
    flight.layout(LAPTOP, path, FAR_SIDE);
    const camera = new THREE.PerspectiveCamera(30, LAPTOP);
    const blocks = numbers('BLOCK');
    const before = (u: number) => {
      path.pose(camera, u);
      const x = flight.at(u, camera).eye.x - CORE.x;
      return numbers('SHEET').map((sheet, i) => (sheet > x ? dust(sheet - x, AHEAD, 0, 0, blocks[i]) : 0));
    };
    expect(Math.max(...before(VEILED))).toBeGreaterThan(THICK);
    expect(Math.max(...before(CLEAR))).toBeLessThan(NONE);
  });
});

describe('the haze before the star clouds', () => {
  const BEARING = THREE.MathUtils.degToRad(-10.7);
  const swaying = 'float smooth_(vec3 p, int octaves, float falls) { return .3 * sin(p.z); }';
  const maps = new Glsl(`${designFragment('light')}\n${swaying}`);
  /** how far beside its place a layer is read, at heights along a line that is upright in the sky */
  const asideOf = (layer: number) =>
    Array.from({ length: 40 }, (_, i) => {
      const height = -0.1 + 0.005 * i;
      const d = [Math.cos(height) * Math.cos(BEARING), Math.cos(height) * Math.sin(BEARING), Math.sin(height)];
      return (maps.call('hazeReadAt', d, layer, maps.call('shoveAt', d)) as readonly number[])[1] - d[1];
    });
  /** a hundredth of a radian is a dozen pixels of the first screen and more */
  const STRAIGHT = 0.01;
  const spread = (values: readonly number[]) => Math.max(...values) - Math.min(...values);

  it('does not end along the upright cells of its noise', () => {
    [0, 1, 2, 3].forEach((layer) => expect(spread(asideOf(layer))).toBeGreaterThan(STRAIGHT));
  });

  it('ends elsewhere on every other layer, so that two edges at one bearing are not one', () => {
    const [first, second] = [asideOf(0), asideOf(1)];
    expect(spread(first.map((aside, i) => aside - second[i]))).toBeGreaterThan(STRAIGHT);
  });
});

describe('the glowing gas', () => {
  const maps = new Glsl(designFragment('gas'));
  /** how far out in its cloud a place counts as, that is so far from its middle in this direction, both in sizes of it */
  const outAt = (cloud: number, angle: number) => Math.hypot(...(maps.call('alongOwn', [Math.cos(angle), Math.sin(angle)], cloud) as readonly number[]));
  const HALF_TURN = Array.from({ length: 180 }, (_, i) => THREE.MathUtils.degToRad(i));
  /** the direction in which it reaches farthest */
  const lengthwise = (cloud: number) => HALF_TURN.reduce((best, angle) => (outAt(cloud, angle) < outAt(cloud, best) ? angle : best));

  it('is in no round balls: each cloud is much longer than it is wide', () => {
    for (const cloud of [0, 1, 5]) {
      const outs = HALF_TURN.map((angle) => outAt(cloud, angle));
      expect(Math.max(...outs) / Math.min(...outs)).toBeGreaterThan(2);
    }
  });

  it('lies along the lanes of dust, more or less, and in no two clouds alike', () => {
    const lines = [0, 1, 2, 3, 4, 5].map((cloud) => Math.sin(2 * lengthwise(cloud)));
    [0, 1, 2, 3, 4, 5].forEach((cloud) => expect(Math.abs(Math.sin(lengthwise(cloud)))).toBeLessThan(Math.SQRT1_2));
    expect(new Set(lines.map((line) => line.toFixed(1))).size).toBe(lines.length);
  });
});
