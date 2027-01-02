import {
  Assembly,
  Y_TO_Z,
  around,
  band,
  box,
  circle,
  compose,
  exactSegments,
  gear,
  pipe,
  sector,
  slab,
  stand,
  stud,
  translate,
  turnZ,
  turned,
} from '../../kit';
import { BORE, GEAR, PINION, PINION_BEARINGS } from './measures';

// The forged ring that everything hangs on: its liner, twelve clamps, a glowing
// seal line, the gear that runs round it and the four gearboxes that drive it.

const { PI, cos, sin } = Math;

const CLAMPS = 12;

export function addRing(body: Assembly, fine: Assembly): void {
  const seg = exactSegments(96, 64);
  const nearSeg = exactSegments(96);
  const liner = turned(
    [
      [BORE, -1.08],
      [BORE, 1.2],
      [1.7, 1.2],
      [1.76, 1.14],
      [1.76, -1.08],
    ],
    nearSeg,
  );
  body.add(liner, 'machined', Y_TO_Z);
  // wear pads round the lip
  around(36, (a, i) => {
    const pad = box(0.05, i % 3 ? 0.2 : 0.12, 0.19, 0.014);
    body.add(pad, i % 3 ? 'forged' : 'copper', compose(turnZ(a), translate(1.6, 0, 1.075)));
  });
  const forging = turned(
    [
      [1.76, -0.95],
      [1.76, 1.02],
      [2.24, 1.02, 0.03],
      [2.36, 0.92, 0.03],
      [2.36, 0.46],
      [2.25, 0.38],
      [2.25, -0.2],
      [2.38, -0.3],
      [2.38, -0.86, 0.03],
      [2.3, -0.95],
    ],
    seg,
  );
  body.add(forging, 'forged', Y_TO_Z);
  body.add(band(1.785, 0.022, 0.03, { seg: nearSeg }), 'seam', compose(translate(0, 0, 1.045), Y_TO_Z));
  const race = turned(
    [
      [2.27, 0.24],
      [2.27, 0.36],
      [2.42, 0.36],
      [2.42, 0.24],
    ],
    seg,
  );
  body.add(race, 'machined', Y_TO_Z);
  addClamps(body, fine);
}

/** Twelve shoes that hold the liner in the forging, and a wedge between every two. */
function addClamps(body: Assembly, fine: Assembly): void {
  const shoe = slab(sector(1.84, 2.28, -0.2, 0.2, { r: 0.035, seg: 8 }), 0.13, 0.02, {
    holes: [sector(1.96, 2.16, -0.12, 0.12, { r: 0.03, seg: 6 })],
  });
  const inlay = slab(sector(1.94, 2.18, -0.13, 0.13, { r: 0.02, seg: 5 }), 0.03, 0.006);
  const tile = slab(sector(1.97, 2.15, -0.112, 0.112, { r: 0.024, seg: 5 }), 0.1, 0.012);
  const HALF_STEP = PI / CLAMPS;
  around(
    CLAMPS,
    (a, i) => {
      const at = (z: number) => compose(turnZ(a), translate(0, 0, z));
      body.add(shoe, 'forged', at(1.02));
      body.add(inlay, 'copper', at(1.02));
      if (i % 3 === 1) body.add(tile, 'ceramic', at(1.05));
      else {
        for (const q of [-0.06, 0, 0.06]) {
          body.add(box(0.15, 0.03, 0.05, 0.008), 'machined', compose(turnZ(a + q), translate(2.06, 0, 1.07)));
        }
      }
      for (const q of [-0.165, 0.165]) {
        for (const r of [1.9, 2.22]) fine.add(stud(0.03), 'machined', compose(turnZ(a + q), translate(r, 0, 1.15)));
      }
      const between = turnZ(a + HALF_STEP);
      body.add(box(0.42, 0.05, 0.05, 0.012), 'machined', compose(between, translate(2.06, 0, 1.045)));
      body.add(box(0.2, 0.014, 0.012, 0.003), 'seam', compose(between, translate(2.04, 0, 1.078)));
      body.add(box(0.13, 0.16, 0.5, 0.03), 'forged', compose(between, translate(2.42, 0, 0.7)));
      fine.add(stud(0.035), 'machined', compose(between, stand([2.485, 0, 0.8], [1, 0, 0])));
      fine.add(stud(0.035), 'machined', compose(between, stand([2.485, 0, 0.58], [1, 0, 0])));
    },
    HALF_STEP,
  );
}

export function addGear(assembly: Assembly): void {
  const teeth = gear(GEAR.teeth, GEAR.radius - 0.055, GEAR.radius + 0.05, { r: 0.006 });
  assembly.add(slab(teeth, 0.3, 0.008, { holes: [circle(2.27, 80)] }), 'forged', translate(0, 0, -0.12));
  around(24, (a) => assembly.add(stud(0.026), 'forged', compose(turnZ(a), translate(2.33, 0, 0.18))));
}

export function addPinion(assembly: Assembly): void {
  const teeth = gear(PINION.teeth, PINION.radius - 0.05, PINION.radius + 0.05, { r: 0.008 });
  const holes = around(4, (a) => circle(0.05, 10, 0.15 * cos(a), 0.15 * sin(a)));
  assembly.add(slab(teeth, 0.34, 0.012, { holes }), 'forged', translate(0, 0, -0.14));
  const cap = turned(
    [
      [0, 0.2],
      [0.07, 0.2],
      [0.07, 0.3],
      [0, 0.3],
    ],
    12,
  );
  assembly.add(cap, 'copper', Y_TO_Z);
}

/** A gearbox behind each pinion, bolted to the ring, with the pipe that oils it. */
export function addGearboxes(body: Assembly, fine: Assembly): void {
  for (const bearing of PINION_BEARINGS) {
    const at = (x: number, y: number, z: number) =>
      compose(turnZ(bearing), translate(GEAR.radius + PINION.radius, 0, 0), translate(x, y, z));
    const housing = turned(
      [
        [0, -0.95, 0.03],
        [0.2, -0.95, 0.03],
        [0.2, -0.5],
        [0.3, -0.44],
        [0.3, -0.2],
        [0, -0.2],
      ],
      28,
    );
    body.add(housing, 'forged', compose(at(0, 0, 0), Y_TO_Z));
    const collar = turned(
      [
        [0.205, -0.86],
        [0.235, -0.86],
        [0.235, -0.8],
        [0.205, -0.8],
      ],
      24,
    );
    body.add(collar, 'copper', compose(at(0, 0, 0), Y_TO_Z));
    body.add(box(0.36, 0.4, 0.22, 0.03), 'forged', at(-0.28, 0, -0.42));
    around(6, (q) => fine.add(stud(0.028), 'machined', at(0.24 * cos(q), 0.24 * sin(q), -0.2)));
    const oilPipe = pipe(
      [
        [-0.1, 0, -0.96],
        [-0.1, 0, -1.12],
        [-0.42, 0, -1.12],
        [-0.62, 0, -1.3],
      ],
      { r: 0.035, bend: 0.1, radial: 8 },
    );
    body.add(oilPipe, 'copper', at(0, 0, 0));
  }
}
