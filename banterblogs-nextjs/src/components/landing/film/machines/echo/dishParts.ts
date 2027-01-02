import {
  around,
  band,
  box,
  circle,
  compose,
  filleted,
  lathe,
  pipe,
  polygon,
  rod,
  rotate,
  sector,
  slab,
  translate,
  turnY,
  turnZ,
  type Assembly,
  type Detail,
  type Vec2,
  type Vec3,
} from '../../kit';
import { addLatches } from './latch';
import { addPanels } from './panels';
import { SEAT, addTruss } from './truss';

export { FOCAL_LENGTH, HINGE } from './dishShape';

// One antenna of the mast in parts, for a dish of radius 1 whose axis is +Y:
// a petal, the head they open round, and the mount that carries it.

const { PI, cos, sin } = Math;

/** How far the elevation axis lies behind the hub, and its height over the turntable. */
export const PIVOT = 0.22;
export const YOKE = 0.4;
/** How far over the hub's own origin the petals are hinged, as rig() lays them. */
const HINGE_RISE = 0.012;
const SIDES = [-1, 1];
/** Where the two elevation wheels stand, across the axis. */
const WHEELS_AT = [-0.225, 0.225];

/** One of `count` petals: panels, the truss that carries them, and the latches that hold it to the next. */
export function addPetal(petal: Assembly, count: number, detail: Detail): void {
  const half = PI / count;
  addPanels(petal, half, detail);
  addTruss(petal, half, detail);
  addLatches(petal, half, detail);
  petal.add(box(0.06, 0.05, 0.05, 0.008), 'copper', translate(0.02, -0.03, 0));
}

/** What the petals open round: hub, horn, sub-reflector, receivers and the wheels that set the elevation. */
export function addHead(head: Assembly, petals: number, detail: Detail): void {
  const seg = detail === 1 ? 40 : 26;
  addHub(head, petals, seg);
  addSubReflector(head, seg);
  addReceivers(head);
  for (const z of WHEELS_AT) addElevationWheel(head, z);
  addSeats(head, petals, seg);
}

function addHub(head: Assembly, petals: number, seg: number): void {
  const body: Vec2[] = [
    [0, -0.17],
    [0.15, -0.17],
    [0.19, -0.14],
    [0.19, -0.03],
    [0.165, 0.0],
    [0.13, 0.015],
    [0, 0.02],
  ];
  head.add(lathe(filleted(body, 0.008), { seg }), 'dark');
  head.add(lathe(hornProfile(), { seg, support: 0 }), 'copper');
  head.add(band(0.185, 0.02, 0.022, { seg }), 'steel', translate(0, -0.02, 0));
  head.add(band(0.19, 0.016, 0.014, { seg }), 'copper', translate(0, -0.12, 0));
  around(petals, (a) => head.add(box(0.05, 0.07, 0.022, 0.005), 'steel', compose(turnY(a), translate(0.2, -0.05, 0))));
}

/** A ring behind the hub with a seat for the rib of every petal: an open one rests in it. */
function addSeats(head: Assembly, petals: number, seg: number): void {
  const RING = { from: 0.15, thick: 0.012 };
  const BLOCK = { long: 0.036, tall: 0.03, wide: 0.032 };
  // a petal's hinge is a little over the hub's own
  const y = SEAT.y + HINGE_RISE;
  const width = SEAT.r + BLOCK.long / 2 - RING.from;
  head.add(band(RING.from, width, RING.thick, { seg, bevel: 0 }), 'dark', translate(0, y, 0));
  around(petals, (a) => {
    const at = compose(turnY(a), translate(SEAT.r, y, 0));
    head.add(box(BLOCK.long, BLOCK.tall, BLOCK.wide, 0.005), 'steel', at);
  });
}

/** The horn in the middle, corrugated on the outside. */
function hornProfile(): Vec2[] {
  const RIBS = 8;
  const profile: Vec2[] = [
    [0.028, 0.02],
    [0.03, 0.07],
  ];
  for (let i = 0; i < RIBS; i++) {
    const r = 0.036 + i * 0.0072;
    const y = 0.07 + i * 0.015;
    profile.push([r + 0.011, y], [r + 0.011, y + 0.007], [r, y + 0.0075], [r, y + 0.015]);
  }
  profile.push([0.104, 0.19], [0.104, 0.2], [0.092, 0.2], [0.03, 0.09], [0, 0.085]);
  return profile;
}

/** The small mirror at the focus on four braced struts, and the cable that feeds its heater. */
function addSubReflector(head: Assembly, seg: number): void {
  const mirror: Vec2[] = [
    [0, 0.4],
    [0.05, 0.404],
    [0.1, 0.418],
    [0.135, 0.436],
    [0.14, 0.445],
    [0.13, 0.452],
    [0.05, 0.47],
    [0.05, 0.5],
    [0.03, 0.51],
    [0, 0.51],
  ];
  head.add(lathe(filleted(mirror, 0.004), { seg }), 'steel');
  head.add(band(0.137, 0.008, 0.012, { seg }), 'copper', translate(0, 0.445, 0));
  around(
    4,
    (a) => {
      const at = (r: number, y: number, turn = 0): Vec3 => [r * cos(a + turn), y, r * sin(a + turn)];
      const next = PI / 2;
      head.add(rod(at(0.158, 0.0), at(0.118, 0.44), 0.0075, 6), 'steel');
      head.add(rod(at(0.139, 0.21), at(0.139, 0.21, next), 0.0045, 4), 'steel');
      head.add(rod(at(0.158, 0.0), at(0.139, 0.21, next), 0.0035, 4), 'steel');
      head.add(rod(at(0.139, 0.21), at(0.118, 0.44, next), 0.0035, 4), 'steel');
    },
    PI / 4,
  );
  const cable: Vec3[] = [
    [0.14, 0.01, 0.075],
    [0.125, 0.12, 0.09],
    [0.12, 0.26, 0.07],
    [0.1, 0.4, 0.075],
    [0.05, 0.49, 0.03],
  ];
  head.add(pipe(cable, { r: 0.0065, radial: 6, soft: true, step: 0.05 }), 'black');
}

/** Behind the hub: a drum, receivers in a ring round it, and a waveguide. */
function addReceivers(head: Assembly): void {
  const drum: Vec2[] = [
    [0, -0.36],
    [0.1, -0.36],
    [0.12, -0.34],
    [0.12, -0.17],
    [0, -0.17],
  ];
  head.add(lathe(filleted(drum, 0.008), { seg: 24 }), 'hull');
  around(
    6,
    (a, i) =>
      head.add(box(0.06, 0.13, 0.085, 0.008), i % 2 ? 'hull' : 'dark', compose(turnY(a), translate(0.145, -0.255, 0))),
    0.3,
  );
  const waveguide: Vec3[] = [
    [0, -0.35, 0],
    [0, -0.41, 0],
    [0.05, -0.44, 0.03],
    [0.12, -0.41, 0.07],
    [0.14, -0.32, 0.1],
  ];
  head.add(pipe(waveguide, { r: 0.017, radial: 8, soft: true, step: 0.05 }), 'copper');
}

/** Half a toothed wheel about the elevation axis. */
function addElevationWheel(head: Assembly, z: number): void {
  const TEETH = 40;
  const wheel = slab(sector(0.2, 0.262, PI * 0.95, PI * 2.05, { r: 0.004, seg: 24 }), 0.022, 0.003);
  head.add(wheel, 'steel', translate(0, -PIVOT, z - 0.011));
  for (let i = 0; i < TEETH; i++) {
    const angle = PI * (0.96 + (1.08 * i) / (TEETH - 1));
    head.add(
      box(0.013, 0.011, 0.022, 0.002),
      'steel',
      compose(translate(0, -PIVOT, z), turnZ(angle), translate(0.266, 0, 0)),
    );
  }
  for (const halfTurns of [1.2, 1.5, 1.8]) {
    const rimPoint: Vec3 = [0.21 * cos(PI * halfTurns), -PIVOT + 0.21 * sin(PI * halfTurns), z];
    head.add(rod([0, -PIVOT, z], rimPoint, 0.012, 5), 'dark');
  }
  head.add(rod([0, -PIVOT, z * 0.6], [0, -PIVOT, z * 1.3], 0.035, 12), 'copper');
}

/** The turntable and the yoke that holds the elevation axis. */
export function addMount(mount: Assembly): void {
  const turntable: Vec2[] = [
    [0, -0.03],
    [0.17, -0.03],
    [0.19, 0],
    [0.19, 0.05],
    [0.15, 0.06],
    [0.15, 0.1],
    [0, 0.1],
  ];
  mount.add(lathe(filleted(turntable, 0.006), { seg: 32 }), 'dark');
  mount.add(band(0.187, 0.012, 0.02, { seg: 32 }), 'copper', translate(0, 0.025, 0));
  mount.add(box(0.26, 0.05, 0.66, 0.012), 'hull', translate(0, 0.12, 0));
  const cheekShape: Vec2[] = [
    [-0.13, 0.13],
    [0.13, 0.13],
    [0.065, YOKE - 0.02],
    [0.05, YOKE + 0.05],
    [-0.05, YOKE + 0.05],
    [-0.065, YOKE - 0.02],
  ];
  const cheek = slab(polygon(cheekShape, 0.02), 0.04, 0.008, { holes: [circle(0.034, 16, 0, 0.215)] });
  const bearing: Vec2[] = [
    [0, 0],
    [0.05, 0],
    [0.05, 0.03],
    [0.03, 0.045],
    [0, 0.045],
  ];
  for (const s of SIDES) {
    mount.add(cheek, 'hull', translate(0, 0, s * 0.29 - 0.02));
    mount.add(
      lathe(filleted(bearing, 0.004), { seg: 20 }),
      'steel',
      compose(translate(0, YOKE, s * 0.31), rotate((s * PI) / 2, 0, 0)),
    );
  }
  mount.add(rod([0, 0.19, -0.16], [0, 0.19, 0.16], 0.045, 12), 'dark');
  for (const z of WHEELS_AT) {
    const pinion = compose(translate(0, 0.19 - 0.06 + 0.02, z), rotate(PI / 2, 0, 0));
    mount.add(band(0.026, 0.012, 0.03, { seg: 14 }), 'copper', pinion);
  }
  for (const s of SIDES) {
    const hose: Vec3[] = [
      [-0.12, 0.1, s * 0.12],
      [-0.27, 0.16, s * 0.2],
      [-0.24, 0.32, s * 0.24],
      [-0.1, YOKE + 0.02, s * 0.2],
      [-0.05, YOKE - 0.03, s * 0.1],
    ];
    mount.add(pipe(hose, { r: 0.012, radial: 6, soft: true, step: 0.06 }), 'black');
  }
}
