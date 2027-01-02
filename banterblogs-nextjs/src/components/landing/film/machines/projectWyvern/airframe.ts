import {
  Y_TO_Z,
  band,
  box,
  city,
  circle,
  compose,
  filleted,
  lathe,
  loft,
  pipe,
  polygon,
  rod,
  rotate,
  slab,
  stand,
  stud,
  translate,
  turnZ,
  type Assembly,
  type KitGeometry,
  type LoftStation,
} from '../../kit';
import { SIDES } from './common';

// The hull with everything that is bolted to it: armour, engine deck,
// radiators, leg mounts, hinges, tail fins, the face and the belly.

const { PI } = Math;

export function addAirframe(body: Assembly, fine: Assembly): void {
  addHull(body);
  addArmour(body);
  addEngineDeck(body);
  for (const s of SIDES) addFlank(body, s);
  addFace(body);
  addTurret(body);
  addBelly(body);
  for (let i = 0; i < 12; i++) {
    for (const s of SIDES) fine.add(stud(0.011), 'steel', stand([s * 0.34, 0.345, -0.28 + i * 0.075], [s * 0.4, 1, 0]));
  }
  for (let i = 0; i < 9; i++) {
    for (const s of SIDES) fine.add(stud(0.012), 'steel', stand([s * 0.545, 0.07, -0.3 + i * 0.12], [s, 0.2, 0]));
  }
}

/** An eight-sided section, half `w` wide, from `down` under y to `up` over it. */
const section = (z: number, w: number, down: number, up: number, y = 0): LoftStation => ({
  z,
  r: 0.035,
  corners: [
    [-w * 0.5, y + up],
    [w * 0.5, y + up],
    [w, y + up * 0.42],
    [w, y - down * 0.3],
    [w * 0.62, y - down],
    [-w * 0.62, y - down],
    [-w, y - down * 0.3],
    [-w, y + up * 0.42],
  ],
});

function addHull(body: Assembly): void {
  const hull = loft([
    section(-1.78, 0.13, 0.1, 0.12, 0.05),
    section(-1.55, 0.25, 0.18, 0.2, 0.03),
    section(-1.05, 0.42, 0.27, 0.27),
    section(-0.45, 0.53, 0.32, 0.32),
    section(0.42, 0.54, 0.33, 0.33),
    section(1.0, 0.45, 0.3, 0.29),
    section(1.42, 0.33, 0.24, 0.22, -0.02),
    section(1.7, 0.2, 0.15, 0.12, -0.05),
  ]);
  body.add(hull, 'skin');
}

/** An armour shell, flat below. Each station: [z, half width, bottom, top]. */
const shell = (stations: readonly (readonly [z: number, w: number, bottom: number, top: number])[]): KitGeometry =>
  loft(
    stations.map(([z, w, bottom, top]) => ({
      z,
      r: 0.03,
      corners: [
        [-w * 0.56, top],
        [w * 0.56, top],
        [w, bottom + (top - bottom) * 0.35],
        [w, bottom],
        [-w, bottom],
        [-w, bottom + (top - bottom) * 0.35],
      ],
    })),
  );

/** Pale armour over the back, in two pieces, and one along each flank. */
function addArmour(body: Assembly): void {
  const nose = shell([
    [0.62, 0.36, 0.24, 0.385],
    [1.05, 0.32, 0.2, 0.345],
    [1.44, 0.22, 0.12, 0.25],
    [1.62, 0.14, 0.04, 0.15],
  ]);
  const back = shell([
    [-0.34, 0.33, 0.28, 0.41],
    [0.1, 0.36, 0.28, 0.425],
    [0.56, 0.365, 0.25, 0.395],
  ]);
  const flank = shell([
    [-0.35, 0.05, 0.0, 0.2],
    [0.1, 0.055, 0.0, 0.22],
    [0.62, 0.05, 0.0, 0.2],
  ]);
  body.add(nose, 'ceramic');
  body.add(back, 'ceramic');
  for (const s of SIDES) {
    body.add(
      flank,
      'ceramic',
      compose(translate(s * 0.545, -0.06, 0.05), turnZ((-s * PI) / 2), translate(0, -0.05, 0)),
    );
  }
}

/** Intake, cooling fins over a glow, two exhausts. */
function addEngineDeck(body: Assembly): void {
  body.add(box(0.52, 0.12, 0.86, 0.03), 'graphite', translate(0, 0.34, -0.82));
  body.add(box(0.38, 0.03, 0.62, 0.006), 'seam', translate(0, 0.392, -0.8));
  for (let i = 0; i < 13; i++) body.add(box(0.46, 0.075, 0.017, 0.004), 'steel', translate(0, 0.43, -1.1 + i * 0.05));
  const nozzle = filleted(
    [
      [0.075, -0.16],
      [0.1, -0.16],
      [0.125, 0.1],
      [0.1, 0.2],
      [0.07, 0.2],
      [0.09, 0.08],
    ],
    0.008,
  );
  for (const s of SIDES) {
    body.add(box(0.035, 0.09, 0.72, 0.01), 'graphite', translate(s * 0.245, 0.43, -0.8));
    const exhaust = compose(translate(s * 0.2, 0.27, -1.4), rotate(-PI / 2 - 0.12));
    body.add(lathe(nozzle, { seg: 24, closed: true, support: 0 }), 'steel', exhaust);
    const glow = compose(translate(s * 0.2, 0.263, -1.42), rotate(PI - 0.12));
    body.add(slab(circle(0.082, 18), 0.01, 0.002), 'seam', glow);
  }
}

/** One side: a radiator over a glow, pipe runs, leg mounts, hinges, a tail fin. */
function addFlank(body: Assembly, s: number): void {
  body.add(box(0.03, 0.17, 0.62, 0.006), 'seam', translate(s * 0.505, -0.02, -0.78));
  for (let i = 0; i < 15; i++) {
    body.add(box(0.1, 0.24, 0.014, 0.003), 'graphite', translate(s * 0.5, -0.01, -1.07 + i * 0.042));
  }
  body.add(box(0.13, 0.03, 0.68, 0.01), 'steel', translate(s * 0.5, 0.125, -0.78));
  body.add(box(0.13, 0.03, 0.68, 0.01), 'steel', translate(s * 0.5, -0.145, -0.78));
  const fuelLine = pipe(
    [
      [s * 0.36, -0.3, -1.15],
      [s * 0.45, -0.29, -0.9],
      [s * 0.45, -0.31, 0.7],
      [s * 0.3, -0.27, 1.15],
    ],
    { r: 0.022, bend: 0.1, radial: 8, step: 0 },
  );
  body.add(fuelLine, 'copper');
  const returnLine = pipe(
    [
      [s * 0.4, -0.32, -1.0],
      [s * 0.4, -0.345, -0.6],
      [s * 0.4, -0.345, 0.5],
    ],
    { r: 0.015, bend: 0.06, radial: 7, step: 0 },
  );
  body.add(returnLine, 'steel');
  for (const z of [-0.82, 0.82]) addLegMount(body, s, z);
  for (const z of [-0.66, 0.66]) addHinge(body, s, z);
  addTailFin(body, s);
}

/** A stub wing that carries a leg. */
function addLegMount(body: Assembly, s: number, z: number): void {
  const wing = polygon(
    [
      [0, -0.1],
      [0.2, -0.09],
      [0.2, 0.06],
      [0, 0.13],
    ],
    0.02,
  );
  const outward = compose(translate(s * 0.44, -0.12, z), rotate(0, s > 0 ? 0 : PI, 0), translate(0, 0, -0.15));
  body.add(slab(wing, 0.3, 0.02), 'skin', outward);
  const socket = filleted(
    [
      [0, -0.1],
      [0.095, -0.1],
      [0.095, 0.1],
      [0.06, 0.13],
      [0, 0.13],
    ],
    0.012,
  );
  body.add(lathe(socket, { seg: 22, support: 0 }), 'graphite', translate(s * 0.63, -0.1, z));
}

/** Where an arm turns. */
function addHinge(body: Assembly, s: number, z: number): void {
  const housing = filleted(
    [
      [0, -0.15],
      [0.15, -0.15],
      [0.17, -0.1],
      [0.17, 0.12],
      [0.15, 0.16],
      [0, 0.16],
    ],
    0.012,
  );
  body.add(lathe(housing, { seg: 28, support: 0 }), 'graphite', translate(s * 0.42, 0.1, z));
  body.add(band(0.17, 0.012, 0.05, { seg: 28 }), 'copper', translate(s * 0.42, 0.1, z));
}

/** Leaning outward, with a pale tip. */
function addTailFin(body: Assembly, s: number): void {
  const root = compose(translate(s * 0.14, 0.12, -1.2), turnZ(-s * 0.42), rotate(0, PI / 2, 0));
  const fin = polygon(
    [
      [0, 0],
      [0.42, 0.42],
      [0.66, 0.46],
      [0.6, 0],
    ],
    0.02,
  );
  body.add(slab(fin, 0.03, 0.01), 'skin', compose(root, translate(0, 0, -0.015)));
  const tip = polygon(
    [
      [0.36, 0.36],
      [0.44, 0.44],
      [0.67, 0.48],
      [0.655, 0.38],
    ],
    0.012,
  );
  body.add(slab(tip, 0.036, 0.008), 'ceramic', compose(root, translate(0, 0, -0.018)));
}

/** A dark visor with three eyes in it. */
function addFace(body: Assembly): void {
  const visor = loft([
    section(1.6, 0.235, 0.06, 0.1, -0.035),
    section(1.74, 0.17, 0.045, 0.065, -0.04),
    section(1.79, 0.13, 0.035, 0.045, -0.04),
  ]);
  body.add(visor, 'glassy');
  for (const [x, r] of [
    [-0.085, 0.036],
    [0.085, 0.036],
    [0, 0.026],
  ]) {
    const bezel = filleted(
      [
        [r * 0.7, 0],
        [r, 0],
        [r, 0.03],
        [r * 0.7, 0.024],
      ],
      0.003,
    );
    const place = compose(translate(x, -0.035, 1.785), Y_TO_Z);
    body.add(lathe(bezel, { seg: 20, closed: true, support: 0 }), 'steel', place);
    body.add(slab(circle(r * 0.62, 14), 0.006, 0.002), 'seam', translate(x, -0.035, 1.79));
  }
}

/** The camera under the nose. */
function addTurret(body: Assembly): void {
  const ball = filleted(
    [
      [0, -0.17],
      [0.1, -0.15],
      [0.17, -0.05],
      [0.17, 0.06],
      [0.13, 0.11],
      [0, 0.11],
    ],
    0.03,
  );
  body.add(lathe(ball, { seg: 28 }), 'graphite', translate(0, -0.36, 1.12));
  const barrel = filleted(
    [
      [0, 0.12],
      [0.085, 0.12],
      [0.105, 0.17],
      [0.105, 0.2],
      [0.075, 0.2],
      [0.07, 0.175],
      [0, 0.17],
    ],
    0.006,
  );
  const centre = translate(0, -0.38, 1.12);
  body.add(lathe(barrel, { seg: 24, support: 0 }), 'copper', compose(centre, rotate(PI / 2 + 0.25)));
  const lens = slab(circle(0.066, 20), 0.008, 0.002);
  body.add(lens, 'glassy', compose(centre, rotate(0.25), translate(0, 0, 0.172)));
}

/** The bay, the landing lamp, and two antennas on the back. */
function addBelly(body: Assembly): void {
  body.add(box(0.56, 0.13, 1.15, 0.03), 'graphite', translate(0, -0.36, 0.05));
  const bay = city(0.48, 1.05, { seed: 15, min: 0.09, depth: 0.03 });
  body.add(bay, 'graphite', stand([0, -0.42, 0.05], [0, -1, 0]), { metal: 'steel', dark: 'graphite' });
  body.add(slab(circle(0.07, 20), 0.012, 0.004), 'lamp', compose(translate(0, -0.425, 0.78), rotate(PI / 2)));
  body.add(rod([0.08, 0.36, -0.42], [0.1, 0.95, -0.62], 0.008, 5, 0.003), 'steel');
  body.add(rod([-0.08, 0.36, -0.42], [-0.12, 0.8, -0.56], 0.008, 5, 0.003), 'steel');
}
