import type * as THREE from 'three';
import {
  CITY_MATERIALS,
  box,
  city,
  compose,
  polygon,
  rod,
  rotate,
  roundRect,
  slab,
  translate,
  type Assembly,
  type Vec2,
} from '../../kit';
import { addChair } from './chair';
import { RAIL, RAIL_APART, ROOM, SCREENS } from './room';

// What stands in the room: the rail at the window, the masts of the screens,
// the frame of one screen, and the operators' desks.

const { PI } = Math;
const SIDES = [-1, 1];

/** Posts, a copper hand rail and two wires. */
export function addRail(body: Assembly, fine: Assembly): void {
  const { rail: z, railHeight } = ROOM;
  const { reach, posts, post, bar, wire, wires } = RAIL;
  body.add(rod([-reach, railHeight, z], [reach, railHeight, z], bar, 10), 'copper');
  for (const y of wires) fine.add(rod([-reach, y, z], [reach, y, z], wire, 5), 'steel');
  for (let i = 0; i < posts; i++) {
    const x = -reach + i * RAIL_APART;
    body.add(box(post * 2, railHeight - 0.01, 0.03, 0.004), 'steel', translate(x, railHeight / 2, z));
    body.add(box(0.05, 0.016, 0.07, 0.005), 'dark', translate(x, 0.008, z));
  }
}

/** The mast on either side that two screens rise on. */
export function addMasts(body: Assembly): void {
  const z = SCREENS[0].z - 0.13;
  for (const s of SIDES) {
    const x = s * 1.69;
    const mast = slab(roundRect(0.055, 0.03, 0.01), 1.16, 0.004);
    body.add(mast, 'steel', compose(translate(x, 0, z), rotate(-PI / 2)));
    body.add(box(0.012, 1.1, 0.008, 0.002), 'black', translate(x, 0.58, z + 0.017));
    body.add(box(0.26, 0.05, 0.2, 0.016), 'dark', translate(x, 0.025, z));
  }
}

/** What holds a screen, for a face of 1 by 1. */
export function addScreenFrame(frame: Assembly): void {
  frame.add(slab(roundRect(1.03, 1.03, 0.05), 0.02, 0.006), 'dark', translate(0, 0, -0.03));
  frame.add(box(1.0, 0.03, 0.03, 0.006), 'copper', translate(0, -0.515, -0.006));
  frame.add(box(0.34, 0.3, 0.03, 0.01), 'hull', translate(0, 0, -0.04));
  frame.add(box(0.12, 0.14, 0.1, 0.016), 'steel', translate(0, 0, -0.08));
}

/** The desks: two pairs, each turned towards the middle. x, z, radians, and how far its chair is swung round from it. */
const DESKS = [
  [1.52, -0.42, -0.3, 0.5],
  [-1.56, -0.42, 0.3, -0.62],
  [1.72, 0.82, -0.34, 0.3],
  [-1.8, 0.82, 0.34, -0.4],
];

export function addDesks(body: Assembly, fine: Assembly): void {
  const FIRST_SEED = 4;
  DESKS.forEach(([x, z, turn, swung], i) => {
    const place = compose(translate(x, 0, z), rotate(0, turn, 0));
    addDesk(body, fine, place, FIRST_SEED + i);
    addChair(body, compose(place, translate(0.03, 0, 0.36), rotate(0, swung, 0)));
  });
}

/** An operator's desk, facing -Z. */
function addDesk(body: Assembly, fine: Assembly, place: THREE.Matrix4, seed: number): void {
  const at = (x: number, y: number, z: number) => compose(place, translate(x, y, z));
  body.add(slab(roundRect(0.92, 0.36, 0.05), 0.026, 0.006), 'dark', compose(at(0, 0.246, 0), rotate(PI / 2)));
  body.add(box(0.9, 0.012, 0.012, 0.004), 'copper', at(0, 0.232, 0.176));
  body.add(box(0.8, 0.006, 0.008, 0.002), 'lamp', at(0, 0.216, -0.1));
  const leg: Vec2[] = [
    [-0.15, 0],
    [0.13, 0],
    [0.09, 0.22],
    [-0.17, 0.22],
  ];
  for (const s of SIDES) {
    body.add(slab(polygon(leg, 0.02), 0.03, 0.006), 'hull', compose(at(s * 0.4 - 0.015, 0, 0), rotate(0, PI / 2)));
  }
  body.add(box(0.76, 0.15, 0.03, 0.01), 'hull', at(0, 0.14, -0.13));
  // the console, tilted towards the seat
  const top = compose(at(0, 0.268, -0.04), rotate(0.3));
  body.add(slab(roundRect(0.66, 0.17, 0.02), 0.014, 0.004), 'black', compose(top, rotate(-PI / 2)));
  fine.add(
    city(0.6, 0.13, { seed, min: 0.024, depth: 0.007, gap: 0.005 }),
    'dark',
    compose(top, translate(0, 0.012, 0), rotate(-PI / 2)),
    CITY_MATERIALS,
  );
  for (const x of [-0.2, 0.02, 0.17]) {
    body.add(box(0.07, 0.004, 0.012, 0.001), 'lamp', compose(top, translate(x, 0.02, 0.055)));
  }
}
