import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Glsl } from '../engine/__tests__/runGlsl';
import { packAssemblies, setDetail, unpackParts } from '../kit';
import { isInstanced, isMesh } from '../kit/flags';
import { MACHINES } from '../machines';
import { HATCH, HOOPS, RAIL, ROOM } from '../machines/jarvisConsole/room';
import { ROOM_GLSL } from '../machines/jarvisConsole/roomLight';
import { standInMaterials } from '../materials/standIns';
import { BlankCanvas } from './blankCanvas';
import { eachPoint } from './standInRigs';

// The bridge as the lens sees it from the tunnel: the polished floor under it, what that mirrors of the window, and
// what lines the way in.

const { PI, abs, cos, sin } = Math;
const COUNTS = { reports: 1, measurements: 1 };
const SIDES = [
  ['left', -1],
  ['right', 1],
] as const;

let root: THREE.Object3D;
/** The functions of the floor's own shader, without the comments, which the runner does not know. */
const shader = new Glsl(ROOM_GLSL.replace(/\/\*[^]*?\*\//g, ''));

beforeAll(() => {
  vi.stubGlobal('OffscreenCanvas', BlankCanvas);
  setDetail(0.5);
  const { build, rig } = MACHINES['jarvis-console'];
  const parts = unpackParts(packAssemblies(build({ detail: 0.5, counts: COUNTS })));
  ({ root } = rig(parts, standInMaterials()));
  root.updateMatrixWorld(true);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

/** Every triangle near the level of the floor that lies under the line from the window to the end of the tunnel at x. */
function under(x: number): { name: string; triangle: THREE.Triangle }[] {
  const near = new THREE.Box3(new THREE.Vector3(x, -0.1, ROOM.rail), new THREE.Vector3(x, 0.2, HATCH.end));
  const found: { name: string; triangle: THREE.Triangle }[] = [];
  root.traverse((object) => {
    if (!isMesh(object) || isInstanced(object)) return;
    const { attributes, index } = object.geometry;
    for (let i = 0; i < (index?.count ?? 0); i += 3) {
      const triangle = new THREE.Triangle();
      [triangle.a, triangle.b, triangle.c].forEach((corner, k) => {
        corner.fromBufferAttribute(attributes.position, index?.getX(i + k) ?? 0).applyMatrix4(object.matrixWorld);
      });
      const box = new THREE.Box3().setFromPoints([triangle.a, triangle.b, triangle.c]);
      if (box.intersectsBox(near)) found.push({ name: object.name, triangle });
    }
  });
  return found;
}

describe('the polished floor', () => {
  it.each([-0.6, 0, 0.6])('goes on from the window to the end of the tunnel, with nothing on it, at x = %s', (x) => {
    const [ABOVE, STEP] = [0.2, 0.04];
    const triangles = under(x);
    const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const hit = new THREE.Vector3();
    for (let z = ROOM.rail + 0.1; z < HATCH.end - 0.05; z += STEP) {
      ray.origin.set(x, ABOVE, z);
      let top = { name: 'nothing', y: -Infinity };
      for (const { name, triangle } of triangles) {
        const { a, b, c } = triangle;
        if (ray.intersectTriangle(a, b, c, true, hit) && hit.y > top.y) top = { name, y: hit.y };
      }
      expect(top.name, `at ${z.toFixed(2)}`).toBe('glassy');
      expect(abs(top.y)).toBeLessThan(1e-3);
    }
  });
});

/** An eye in the tunnel, where the lens stands while the caption does. */
const EYE = new THREE.Vector3(0, 0.5, 3.9);

describe('the window in the floor', () => {
  /** The light that comes back from where the floor mirrors the point at radius r and angle a of the window, `off` in front of its wall. */
  function mirrored(r: number, a: number, off: number): readonly number[] {
    const point = new THREE.Vector3(r * cos(a), ROOM.eye + r * sin(a), ROOM.wall + off);
    const below = EYE.clone().setY(-EYE.y);
    const way = point.clone().sub(below);
    const from = below.addScaledVector(way, EYE.y / way.y);
    const light = shader.call('bHoops', from.toArray(), [way.x / -way.z, way.y / -way.z], 0.002);
    if (typeof light !== 'object') throw new Error('no colour came back');
    return light;
  }

  // the left half of the ring, from a little over the sill to near its top
  const ANGLES = [0.56, 0.7, 0.85, 1].map((share) => share * PI);

  it.each([
    ['the ring', ROOM.glass, -0.05, 0.9],
    ['the edge of the brow before it', ROOM.glass + 0.03, 0.045, 0.6],
    ['the lip behind it', ROOM.glass - 0.012, -0.2, 0.5],
    ['the ring that its spokes run in to, all the way up', HOOPS.middle.radius, -0.2, 0.6],
  ])('has %s, in the orange it has itself', (_, r, off, least) => {
    for (const a of ANGLES) {
      const [red, green, blue] = mirrored(r, a, off);
      expect(red, `at ${a}`).toBeGreaterThan(least * 0.5);
      expect(red).toBeGreaterThan(green * 3.5);
      expect(green).toBeGreaterThan(blue);
    }
  });

  it('keeps the dark gaps between them, and leaves the opening free', () => {
    for (const a of ANGLES) {
      for (const [r, off] of [
        [ROOM.glass + 0.015, 0.02],
        [ROOM.glass - 0.006, -0.15],
        [ROOM.glass - 0.15, -0.2],
      ]) {
        expect(mirrored(r, a, off)[0], `${r} at ${a}`).toBeLessThan(0.05);
      }
    }
  });
});

describe('the person in the floor', () => {
  /** how finely the two outlines are compared, and how far apart they may be, in the bridge's own units: a person is 0.555 tall */
  const CELL = 0.01;
  const APART = 0.014;
  const WIDE = 0.14;
  const TALL = 0.6;
  const middleOf = (i: number, j: number): [number, number] => [(i + 0.5) * CELL - WIDE, (j + 0.5) * CELL];

  it('has the outline of the one at the rail', () => {
    const found = root.getObjectByName('cloth');
    if (!found || !isMesh(found)) throw new Error('nobody is at the rail');
    const { attributes, index } = found.geometry;
    const [x] = ROOM.figure;
    /** the cells that are seen to be covered from the room */
    const covered = new Set<number>();
    const across = Math.round((2 * WIDE) / CELL);
    const point = new THREE.Vector3();
    for (let i = 0; i < (index?.count ?? 0); i += 3) {
      const corners = [0, 1, 2].map((k) => {
        point.fromBufferAttribute(attributes.position, index?.getX(i + k) ?? 0).applyMatrix4(found.matrixWorld);
        return new THREE.Vector3(point.x - x, point.y, 0);
      });
      const triangle = new THREE.Triangle(corners[0], corners[1], corners[2]);
      const { min, max } = new THREE.Box3().setFromPoints(corners);
      for (let j = Math.floor(min.y / CELL); j <= max.y / CELL; j++) {
        for (let c = Math.floor((min.x + WIDE) / CELL); c <= (max.x + WIDE) / CELL; c++) {
          const [px, py] = middleOf(c, j);
          if (j >= 0 && triangle.containsPoint(point.set(px, py, 0))) covered.add(j * across + c);
        }
      }
    }
    expect(covered.size).toBeGreaterThan(300);
    for (let j = 0; j < TALL / CELL; j++) {
      for (let c = 0; c < across; c++) {
        const [px, py] = middleOf(c, j);
        const away = Number(shader.call('bPerson', [px, py]));
        if (covered.has(j * across + c)) expect(away, `covered at ${px}, ${py}`).toBeLessThan(APART);
        else expect(away, `free at ${px}, ${py}`).toBeGreaterThan(-APART);
      }
    }
  });

  it('is looked for wherever they are in the way, and hides nothing anywhere else', () => {
    const [x, z] = ROOM.figure;
    const SOFT = 0.004;
    for (const away of [0.2, 0.8, 2]) {
      for (let across = -0.2; across <= 0.2; across += 0.02) {
        for (let up = 0.02; up < 0.7; up += 0.04) {
          const s = 0.004 + SOFT * away;
          const hidden = 1 - Number(shader.call('bPastPerson', [x + across, 0, z + away], [0, up / away], SOFT));
          const d = Number(shader.call('bPerson', [across, up]));
          expect(hidden).toBeCloseTo(1 - THREE.MathUtils.smoothstep(d, -s, s), 3);
        }
      }
    }
  });
});

describe('the rail in the floor', () => {
  const EDGE = 0.001;
  /** how much of the hand rail, and of what is under it, the floor has at a place in the plane of the rail */
  const railAt = (x: number, y: number): readonly number[] => {
    const seen = shader.call('bRail', [x, y], EDGE);
    if (typeof seen !== 'object') throw new Error('no rail came back');
    return seen;
  };

  it('has its posts, its wires and its hand rail where they are modelled', () => {
    const metal = { copper: 0, steel: 0 };
    root.traverse((object) => {
      if (object.name !== 'copper' && object.name !== 'steel') return;
      const { name } = object;
      eachPoint(object, ({ x, y, z }) => {
        // the rail alone: no more than half a post before or behind its plane
        if (abs(z - ROOM.rail) > 0.016 || abs(x) > RAIL.reach - 0.02 || y < 0.02 || y > ROOM.railHeight + 0.02) return;
        metal[name]++;
        const [bar, under] = railAt(x * 0.9999, y);
        expect(bar + under, `${name} at ${x}, ${y}`).toBeGreaterThan(0.25);
      });
    });
    expect(metal.copper + metal.steel).toBeGreaterThan(40);
  });

  it('is open between them', () => {
    for (const x of [-1.2, -0.6, 0, 0.6, 1.2]) {
      for (const y of [0.05, 0.15, 0.25, 0.35]) expect(railAt(x, y), `${x}, ${y}`).toEqual([0, 0]);
    }
    expect(railAt(RAIL.reach + 0.1, ROOM.railHeight)).toEqual([0, 0]);
  });
});

describe('a star in the floor', () => {
  /** how large a pixel of a 1080 line picture is, as a slope */
  const PIXEL = (2 * Math.tan((50 / 2) * (PI / 180))) / 1080;

  /** The slope at which the eye meets the sky in the stone at (x, z), by the tilt of the slab and the wave there. */
  function slopeAt(x: number, z: number, slab: readonly number[], wave: number): number {
    const normal = shader.call('bStone', slab, wave);
    if (typeof normal !== 'object') throw new Error('no normal came back');
    const way = new THREE.Vector3(x, 0, z).sub(EYE).normalize();
    way.reflect(new THREE.Vector3(...normal));
    return way.y / -way.z;
  }

  it('is met once: no wave in the stone and no slab lifts it by more than it can hide', () => {
    for (const x of [-0.8, 0, 0.8]) {
      for (const z of [ROOM.wall + 0.1, -1, 0]) {
        const level = slopeAt(x, z, [0.5, 0.5], 0.5);
        for (const wave of [0, 1]) expect(abs(slopeAt(x, z, [0.5, 0.5], wave) - level), `wave`).toBeLessThan(PIXEL);
        for (const tilt of [0, 1]) expect(abs(slopeAt(x, z, [0.5, tilt], 0.5) - level), `slab`).toBeLessThan(PIXEL);
      }
    }
  });
});

describe.each(SIDES)('the way in, on its %s', (_, side) => {
  it('is lined with covers, cables and small lamps, flat enough to fly past', () => {
    const FACE = { from: HATCH.rear - 0.17, to: HATCH.rear + 0.38, x: HATCH.halfWidth + 0.019 };
    const MOST = 0.08;
    const found = new Map<string, number>();
    let nearest = Infinity;
    const at = new THREE.Vector3();
    root.traverse((object) => {
      if (!isMesh(object)) return;
      const { position } = object.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        at.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
        const x = at.x * side;
        if (at.z < FACE.from || at.z > FACE.to || at.y < -0.01 || at.y > 1.19 || x < 0.9 || x > FACE.x) continue;
        found.set(object.name, (found.get(object.name) ?? 0) + 1);
        // not the strip of light on the floor
        if (at.y > 0.02) nearest = Math.min(nearest, x);
      }
    });
    for (const material of ['lamp', 'hull', 'dark', 'copper', 'black', 'steel']) {
      expect(found.get(material) ?? 0, material).toBeGreaterThan(20);
    }
    expect(HATCH.halfWidth - nearest).toBeLessThan(MOST);
  });
});
