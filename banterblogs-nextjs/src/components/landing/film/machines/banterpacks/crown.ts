import {
  Assembly,
  Y_TO_Z,
  band,
  box,
  compose,
  exactSegments,
  filleted,
  lathe,
  loft,
  pipe,
  rod,
  rotate,
  tank,
  translate,
  truss,
  turned,
  type Vec2,
} from '../../kit';
import { SIDES } from './measures';

// What spans the two pylons: the crown between the masts with the control room
// hung from it, and the propellant tanks between the keels.

const CONTROL_ROOM_WINDOWS = 9;
/** Two of its windows are dark. */
const DARK_WINDOWS = [2, 6];

const roomSection = (width: number, height: number): Vec2[] => [
  [-width / 2, -height * 0.2],
  [-width * 0.42, -height / 2],
  [width * 0.42, -height / 2],
  [width / 2, -height * 0.2],
  [width * 0.46, height / 2],
  [-width * 0.46, height / 2],
];

export function addCrown(body: Assembly): void {
  body.add(truss([-3.35, 3.55, 0], [3.35, 3.55, 0], { w: 0.42, h: 0.42, bays: 16, r: 0.026 }), 'steel');
  body.add(box(6.5, 0.03, 0.3, 0.006), 'deck', translate(0, 3.36, 0));
  const room = [
    [-0.5, 1.1, 0.34],
    [-0.3, 1.36, 0.42],
    [0.3, 1.5, 0.46],
    [0.44, 1.42, 0.3],
  ];
  body.add(
    loft(room.map(([z, width, height]) => ({ z, corners: roomSection(width, height), r: 0.03 }))),
    'forged',
    translate(0, 3.1, 0.12),
  );
  for (let i = 0; i < CONTROL_ROOM_WINDOWS; i++) {
    const at = compose(translate(-0.54 + i * 0.135, 3.1, 0.565), rotate(-0.1, 0, 0));
    body.add(box(0.115, 0.085, 0.02, 0.006), DARK_WINDOWS.includes(i) ? 'glassy' : 'lamp', at);
  }
  body.add(box(1.5, 0.03, 0.2, 0.008), 'machined', translate(0, 3.28, 0.56));
  const hanger = turned(
    [
      [0, 2.42],
      [0.34, 2.42],
      [0.34, 2.56],
      [0.2, 2.62],
      [0.2, 2.9],
      [0, 2.9],
    ],
    28,
  );
  body.add(hanger, 'forged');
  for (const x of [-0.5, 0.5]) body.add(rod([x, 2.9, 0], [x * 1.5, 2.28, 0], 0.035, 8), 'machined');
  // antennas and a dish on the beam
  body.add(rod([0.5, 3.75, 0], [0.5, 4.5, 0], 0.014, 5, 0.005), 'steel');
  body.add(rod([0.66, 3.75, 0.1], [0.66, 4.2, 0.1], 0.01, 5, 0.004), 'steel');
  const dish = lathe(
    filleted(
      [
        [0.02, 0],
        [0.16, 0.03],
        [0.27, 0.1],
        [0.27, 0.115],
        [0.15, 0.05],
        [0.02, 0.02],
      ],
      0.003,
    ),
    { seg: 24, closed: true, support: 0 },
  );
  body.add(dish, 'ceramic', compose(translate(-0.5, 4.02, 0), rotate(0.9, 0, 0.3)));
  body.add(rod([-0.5, 3.75, 0], [-0.5, 4.02, 0], 0.03, 7), 'forged');
}

/** x, y, radius and length of the three tanks: they lie along Z about z = TANKS_Z. */
const TANKS = [
  [-1.42, -3.72, 0.52, 3.0],
  [0, -3.98, 0.6, 3.5],
  [1.42, -3.72, 0.52, 3.0],
];
const TANKS_Z = -0.5;

/** Tanks in pale lagging, strapped to cross beams, each with its own pipe up into the ring. */
export function addTanks(body: Assembly): void {
  for (const z of [-2.6, -0.6, 1.5, 3.4]) {
    body.add(truss([-3.2, -4.72, z], [3.2, -4.72, z], { w: 0.34, h: 0.34, bays: 12, r: 0.022 }), 'steel');
  }
  for (const [x, y, r, length] of TANKS) {
    body.add(tank(r, length, exactSegments(40, 26)), 'ceramic', compose(translate(x, y, TANKS_Z), Y_TO_Z));
    for (const z of [-0.34, -0.12, 0.12, 0.34]) {
      const strap = band(r - 0.004, 0.03, 0.07, { seg: exactSegments(36, 26) });
      body.add(strap, 'forged', compose(translate(x, y, TANKS_Z + z * length), Y_TO_Z));
    }
    for (const z of [-0.34, 0.34]) {
      body.add(box(r * 1.3, 0.5, 0.14, 0.02), 'forged', translate(x, y - r - 0.1, TANKS_Z + z * length));
    }
    const valve = turned(
      [
        [0, length / 2 - 0.02],
        [0.16, length / 2 - 0.02],
        [0.16, length / 2 + 0.05],
        [0.07, length / 2 + 0.08],
        [0.07, length / 2 + 0.2],
        [0, length / 2 + 0.2],
      ],
      20,
    );
    body.add(valve, 'copper', compose(translate(x, y, TANKS_Z), Y_TO_Z));
    const feed = pipe(
      [
        [x, y, length / 2 - 0.32],
        [x, y, length / 2 - 0.1],
        [x, y + 0.55, length / 2 - 0.1],
        [x * 0.62, -2.35, 0.3],
      ],
      { r: 0.05, bend: 0.2, radial: 9 },
    );
    body.add(feed, x ? 'copper' : 'steel');
  }
  for (const s of SIDES) {
    body.add(rod([s * 1.02, -2.2, 0], [s * 1.5, -4.5, 1.5], 0.06, 9), 'forged');
    body.add(rod([s * 1.02, -2.2, -0.3], [s * 1.5, -4.5, -0.6], 0.06, 9), 'forged');
  }
}
