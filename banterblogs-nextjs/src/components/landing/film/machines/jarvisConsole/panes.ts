import * as THREE from 'three';
import { TAU, lerp, type Vec2, type Vec3 } from '../../kit';
import { ROOF, ROOM } from './room';

// The glass of the roof and of the round window: flat shading data only, cheap
// enough to be made on the page.

const { PI, cos, sin } = Math;

/** The panes between two ribs, as angles round the roof. */
const PANES: readonly Vec2[] = [
  [0.26, 0.6],
  [0.64, 1.0],
  [1.04, 1.3],
  [PI - 1.3, PI - 1.04],
  [PI - 1.0, PI - 0.64],
  [PI - 0.6, PI - 0.26],
];
/** Strips that one bent pane is made of, and segments of the round window. */
const STRIPS = 6;
const WINDOW_SEGMENTS = 48;

/** uv runs from 0 to 1 across every pane, so that the shader can find its edges; the round window has none. */
export function paneGeometry(): THREE.BufferGeometry {
  const RADIUS = ROOF.radius - 0.03;
  /** between a pane and the middle of a rib */
  const INSET = 0.1;
  const position: Vec3[] = [];
  const normal: Vec3[] = [];
  const uv: Vec2[] = [];
  const index: number[] = [];

  const onRoof = (a: number, z: number): Vec3 => [RADIUS * cos(a), RADIUS * sin(a) + ROOF.axis, z];
  const outward = (a: number): Vec3 => [cos(a), sin(a), 0];
  const addPane = ([from, to]: Vec2, near: number, far: number) => {
    for (let i = 0; i < STRIPS; i++) {
      const first = position.length;
      const a = lerp(from, to, i / STRIPS);
      const b = lerp(from, to, (i + 1) / STRIPS);
      position.push(onRoof(a, near), onRoof(b, near), onRoof(b, far), onRoof(a, far));
      normal.push(outward(a), outward(b), outward(b), outward(a));
      uv.push([i / STRIPS, 0], [(i + 1) / STRIPS, 0], [(i + 1) / STRIPS, 1], [i / STRIPS, 1]);
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  };
  const supports = [ROOM.wall, ...ROOF.ribs];
  for (let j = 0; j + 1 < supports.length; j++) {
    for (const pane of PANES) addPane(pane, supports[j] + INSET, supports[j + 1] - INSET);
  }

  const first = position.length;
  for (const r of [ROOM.glass, 0]) {
    for (let i = 0; i <= WINDOW_SEGMENTS; i++) {
      const a = (i / WINDOW_SEGMENTS) * TAU;
      position.push([r * cos(a), r * sin(a) + ROOM.eye, ROOM.wall - 0.2]);
      normal.push([0, 0, 1]);
      uv.push([r ? 0 : 0.5, 0.5]);
    }
  }
  const centre = first + WINDOW_SEGMENTS + 1;
  for (let i = 0; i < WINDOW_SEGMENTS; i++) index.push(first + i, first + i + 1, centre + i);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position.flat(), 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal.flat(), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2));
  geometry.setIndex(index);
  return geometry;
}
