import {
  CITY_MATERIALS,
  Y_TO_X,
  around,
  band,
  box,
  city,
  compose,
  exactSegments,
  irisLeaf,
  outline,
  pipe,
  ring,
  rod,
  rotate,
  roundRect,
  sector,
  slab,
  stand,
  stud,
  translate,
  turnZ,
  type Assembly,
} from '../../kit';

// One gate, about the X axis: its ring, one of the magnets round it, and one
// blade of the iris that closes it.

const { PI } = Math;
const SIDES = [-1, 1];

/** A ring of forged steel with armour on both faces, a dark ribbed bore and a thin line of light round each lip. */
export function addGate(gate: Assembly, fine: Assembly): void {
  // the lens passes this close: it stays round at half detail too
  const seg = exactSegments(80, 64);
  const section = outline(
    [
      [0.02, -0.3],
      [0.2, -0.36],
      [0.5, -0.36],
      [0.6, -0.26],
      [0.6, 0.26],
      [0.5, 0.36],
      [0.2, 0.36],
      [0.02, 0.3],
    ],
    { r: 0.025, seg: 2 },
  );
  const hoopAt = (x: number) => compose(translate(x, 0, 0), Y_TO_X);
  gate.add(ring(section, { radius: 0.92, seg }), 'graphite', Y_TO_X);
  gate.add(band(0.93, 0.03, 0.44, { seg }), 'graphite', Y_TO_X);
  for (const x of [-0.17, -0.06, 0.05, 0.16]) gate.add(band(0.905, 0.05, 0.035, { seg }), 'graphite', hoopAt(x));
  for (const s of SIDES) {
    gate.add(band(0.915, 0.012, 0.012, { seg }), 'seam', hoopAt(s * 0.285));
    gate.add(band(0.955, 0.03, 0.03, { seg }), 'copper', hoopAt(s * 0.31));
    gate.add(band(1.485, 0.009, 0.009, { seg }), 'seam', hoopAt(s * 0.355));
  }
  for (const s of SIDES) addArmour(gate, fine, s);
  gate.add(box(0.2, 0.3, 1.3, 0.03), 'dark', translate(-0.3, 1.52, 0));
  // the name plate, on the side the probe comes from
  gate.add(box(0.03, 0.24, 1.2, 0.01), 'hull', translate(-0.41, 1.52, 0));
}

/** Twelve plates on one face of the ring; every third is dark with a handle. */
function addArmour(gate: Assembly, fine: Assembly, s: number): void {
  const PLATES = 12;
  const outer = slab(sector(1.06, 1.455, -0.235, 0.235, { r: 0.03, seg: 6 }), 0.085, 0.015);
  const inner = slab(sector(1.1, 1.24, -0.12, 0.12, { r: 0.015, seg: 4 }), 0.03, 0.006);
  around(
    PLATES,
    (a, i) => {
      const place = compose(translate(s * 0.35, 0, 0), stand([0, 0, 0], [s, 0, 0]), turnZ(a));
      const plain = i % 3 !== 1;
      gate.add(outer, plain ? 'hull' : 'dark', place);
      if (plain) gate.add(inner, 'dark', compose(place, translate(0, 0, 0.083)));
      else gate.add(box(0.16, 0.05, 0.03, 0.006), 'steel', compose(place, translate(1.2, 0, 0.09), turnZ(PI / 2)));
      for (const q of [-0.19, 0.19]) {
        fine.add(stud(0.015), 'steel', compose(place, translate(0, 0, 0.085), turnZ(q), translate(1.41, 0, 0)));
      }
    },
    PI / PLATES,
  );
}

/** A yoke with its winding, standing on the ring. It kicks outward when the probe goes through. */
export function addMagnet(magnet: Assembly): void {
  const TURNS = 5;
  magnet.add(box(0.5, 0.42, 0.4, 0.03), 'steel', translate(0, 0.16, 0));
  for (let i = 0; i < TURNS; i++) {
    const winding = slab(roundRect(0.66, 0.56, 0.1, { seg: 2 }), 0.05, 0.012);
    magnet.add(winding, 'copper', compose(translate(0, i * 0.062, 0), rotate(-PI / 2)));
  }
  magnet.add(box(0.76, 0.09, 0.62, 0.025), 'hull', translate(0, 0.4, 0));
  magnet.add(box(0.4, 0.1, 0.34, 0.02), 'dark', translate(0, 0.49, 0));
  magnet.add(
    city(0.36, 0.3, { seed: 3, min: 0.07, depth: 0.04 }),
    'dark',
    stand([0, 0.53, 0], [0, 1, 0]),
    CITY_MATERIALS,
  );
  for (const x of [-0.31, 0.31]) magnet.add(box(0.012, 0.012, 0.44, 0.003), 'seam', translate(x, 0.345, 0));
  const lead = pipe(
    [
      [0.3, 0.3, 0],
      [0.44, 0.2, 0.2],
      [0.44, -0.02, 0.42],
      [0.3, -0.04, 0.6],
    ],
    { r: 0.03, radial: 7, soft: true, step: 0.12 },
  );
  magnet.add(lead, 'black');
  for (const [x, z] of [
    [-0.2, 0.15],
    [0.2, 0.15],
    [-0.2, -0.15],
    [0.2, -0.15],
  ]) {
    magnet.add(rod([x, -0.22, z], [x, 0.1, z], 0.028, 8), 'steel');
  }
}

const BLADE = { inner: 0.88, outer: 1.36 };
/** Radius of the circle the blades of an iris turn on; a blade is modelled about its own pivot. */
export const PIVOT_CIRCLE = 1.12;

/** A clean blade: honed steel and one hot edge. */
export function addBlade(blade: Assembly): void {
  blade.add(irisLeaf(BLADE.inner, BLADE.outer, 2.1, 0.02), 'slab');
  const edge = slab(sector(0.884, 0.897, 0.12, 1.6, { r: 0.003, seg: 16 }), 0.024, 0.002);
  edge.translate(-PIVOT_CIRCLE, 0, -0.001);
  blade.add(edge, 'seam');
}
