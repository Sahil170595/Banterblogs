import type * as THREE from 'three';
import {
  compose,
  grid,
  lerp,
  merge,
  translate,
  type Assembly,
  type Detail,
  type GridPoint,
  type KitGeometry,
  type MergePart,
  type Vec2,
  type Vec3,
} from '../../kit';
import { HINGE, behind, normalOn, onBack, rivet } from './dishShape';

// The panels of a petal. Each is a tray of sheet metal: a smooth face, its edge
// folded back into a riveted lip, and behind the face hat sections that stiffen it.

const { abs, max, min, round } = Math;

/** How far the lip lies behind the face: what is bolted to the panels stands on it. */
export const LIP = 0.015;
/** The back of the sheet. */
export const SHEET = 0.004;
const LIP_WIDTH = 0.014;
/** Half the joint between two panels: the light behind the dish draws every one. */
const GAP = 0.0075;
/** Every other panel lies this much higher: what is bolted to them reaches down to those. */
export const STEP = 0.004;
/** What a petal's rows of panels lie between. Within NARROW a petal is one panel wide, beyond it two. */
const ROWS = [HINGE + 0.015, 0.36, 0.56, 0.78, 1];
const NARROW = 0.3;
const SIDES = [-1, 1];

interface Fineness {
  /** pieces along an edge of a panel, in the row nearest to the hub and in the others */
  narrow: number;
  wide: number;
  /** the face's own cells */
  face: number;
  /** the edge of the lip is broken, and catches the light */
  broken: boolean;
  rivetSides: number;
  rivetPitch: number;
  /** the first row with rivets */
  riveted: number;
}
const FINENESS: Record<'full' | 'half', Fineness> = {
  full: { narrow: 2, wide: 2, face: 3, broken: true, rivetSides: 5, rivetPitch: 0.0235, riveted: 0 },
  half: { narrow: 1, wide: 2, face: 2, broken: false, rivetSides: 4, rivetPitch: 0.05, riveted: 2 },
};
const RIVET = 0.0027;

/** One panel, and the places on it: x and y run from 0 to 1 across it and out, `inset` is kept from its edges. */
class Panel {
  constructor(
    readonly row: number,
    private readonly low: number,
    private readonly high: number,
    readonly lift: number,
  ) {}

  radius(y: number, inset = 0): number {
    return lerp(ROWS[this.row] + GAP + inset, ROWS[this.row + 1] - GAP - inset, y);
  }
  angle(x: number, r: number, inset = 0): number {
    return lerp(this.low + (GAP + inset) / r, this.high - (GAP + inset) / r, x);
  }
  at(x: number, y: number, inset: number, deep: number): Vec3 {
    const r = this.radius(y, inset);
    const [px, py, pz] = behind(r, this.angle(x, r, inset), deep);
    return [px, py + this.lift, pz];
  }
  /** lays a part on the panel's back */
  place(x: number, y: number, inset: number, deep: number): THREE.Matrix4 {
    const r = this.radius(y, inset);
    return compose(translate(0, this.lift, 0), onBack(r, this.angle(x, r, inset), deep));
  }
  /** its size, across in the middle and out */
  get width(): number {
    const r = this.radius(0.5);
    return r * (this.angle(1, r) - this.angle(0, r));
  }
  get height(): number {
    const [a, b] = [this.at(0.5, 0, 0, 0), this.at(0.5, 1, 0, 0)];
    return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
}

/** The panels of a petal that reaches `half` to either side (radians). */
function panelsOf(half: number): Panel[] {
  return ROWS.slice(1).flatMap((_, row) =>
    (ROWS[row] > NARROW ? SIDES : [0]).map(
      (s) => new Panel(row, s > 0 ? 0 : -half, s < 0 ? 0 : half, STEP * ((row + (s > 0 ? 1 : 0)) % 2)),
    ),
  );
}

export function addPanels(petal: Assembly, half: number, detail: Detail): void {
  const fineness = FINENESS[detail === 1 ? 'full' : 'half'];
  const rivets: MergePart[] = [];
  for (const panel of panelsOf(half)) {
    const cells = panel.row ? fineness.wide : fineness.narrow;
    const parts = [face(panel, fineness.face), sheet(panel), ...lip(panel, cells, fineness.broken)];
    for (const x of stringersOf(panel)) parts.push(stringer(panel, x, cells));
    if (panel.row === ROWS.length - 2) parts.push(crossRib(panel, fineness.wide));
    petal.add(merge(parts), 'dish');
    if (panel.row >= fineness.riveted) rivets.push(...rivetsOf(panel, fineness));
  }
  petal.add(merge(rivets), 'dish');
}

const evenly = (pieces: number) => Array.from({ length: pieces + 1 }, (_, i) => i / pieces);

/** What gathers the waves: bare and smooth. */
function face(panel: Panel, cells: number): KitGeometry {
  const WORN = 0.7;
  const steps = evenly(cells);
  return grid(
    steps.map((y) =>
      steps.map((x): GridPoint => {
        const r = panel.radius(y);
        const angle = panel.angle(x, r);
        const isEdge = x === 0 || x === 1 || y === 0 || y === 1;
        return { p: panel.at(x, y, 0, 0), n: normalOn(r, angle), uv: [r, angle * r], edge: isEdge ? WORN : 0 };
      }),
    ),
  );
}

const away = ([x, y, z]: Vec3): Vec3 => [-x, -y, -z];

/** The back of the sheet. It lies deep between lips and hat sections: less of the sky reaches it beside them. */
function sheet(panel: Panel): KitGeometry {
  const REACH = 0.035;
  const SHADED = 0.3;
  const OPEN = 0.72;
  const near = REACH / panel.height;
  const walls = [0, ...stringersOf(panel), 1];
  const columns = walls.flatMap((x, i) => {
    const wall = { x, sky: SHADED };
    return i ? [{ x: (walls[i - 1] + x) / 2, sky: OPEN }, wall] : [wall];
  });
  const rows = [
    { y: 0, sky: SHADED },
    { y: near, sky: OPEN },
    { y: 1 - near, sky: OPEN },
    { y: 1, sky: SHADED },
  ];
  const points = rows.flatMap(({ y, sky }) => columns.map((at) => ({ x: at.x, y, sky: min(sky, at.sky) })));
  const geometry = grid(
    rows.map((_, j) =>
      points.slice(j * columns.length, (j + 1) * columns.length).map(({ x, y }): GridPoint => {
        const r = panel.radius(y, LIP_WIDTH);
        const angle = panel.angle(x, r, LIP_WIDTH);
        return { p: panel.at(x, y, LIP_WIDTH, SHEET), n: away(normalOn(r, angle)), uv: [r, angle * r] };
      }),
    ),
  );
  points.forEach(({ sky }, i) => geometry.attributes.kit.setX(i, sky));
  return geometry;
}

/** The four edges of a panel: where each runs, and which way is out of the panel there, across and along the dish. */
const EDGES: readonly { from: Vec2; to: Vec2; out: Vec2 }[] = [
  { from: [0, 0], to: [1, 0], out: [0, -1] },
  { from: [1, 0], to: [1, 1], out: [1, 0] },
  { from: [1, 1], to: [0, 1], out: [0, 1] },
  { from: [0, 1], to: [0, 0], out: [-1, 0] },
];

/** The edge of the sheet, folded back twice: its outside, the lip, and its inside. */
function lip(panel: Panel, pieces: number, broken: boolean): KitGeometry[] {
  const BREAK = broken ? 0.002 : 0;
  const DIAGONAL = Math.SQRT1_2;
  /** inset and depth at both ends of a strip, how much it looks out of the panel and backwards, and its wear */
  const strips: { ends: readonly [Vec2, Vec2]; looks: Vec2; edge: Vec2 }[] = [
    { ends: [[0, 0], [0, LIP - BREAK]], looks: [1, 0], edge: [0, 0.3] },
    { ends: [[BREAK, LIP], [LIP_WIDTH, LIP]], looks: [0, 1], edge: [0.2, 0.5] },
    { ends: [[LIP_WIDTH, LIP], [LIP_WIDTH, SHEET]], looks: [-1, 0], edge: [0, -0.8] },
  ];
  if (broken) strips.push({ ends: [[0, LIP - BREAK], [BREAK, LIP]], looks: [DIAGONAL, DIAGONAL], edge: [1, 1] });
  return EDGES.flatMap(({ from, to, out }) =>
    strips.map(({ ends, looks, edge }) =>
      grid(
        ends.map(([inset, deep], end) =>
          evenly(pieces).map((along): GridPoint => {
            const [x, y] = [lerp(from[0], to[0], along), lerp(from[1], to[1], along)];
            const frame = panel.place(x, y, inset, deep).elements;
            // the frame's first axis runs against the angle
            const n = [0, 1, 2].map(
              (k) => looks[0] * (out[1] * frame[4 + k] - out[0] * frame[k]) + looks[1] * frame[8 + k],
            ) as [number, number, number];
            const [u, v] = [along * (abs(to[0] - from[0]) ? panel.width : panel.height), inset + deep];
            return { p: panel.at(x, y, inset, deep), n, uv: [u, v], edge: edge[end] };
          }),
        ),
      ),
    ),
  );
}

/** Where the hat sections run outwards, across the panel from 0 to 1. */
const stringersOf = ({ row }: Panel): number[] => (row === 0 ? [] : row === ROWS.length - 2 ? [1 / 3, 2 / 3] : [0.5]);

/** Across a hat section: how far to either side, and how high over the sheet. */
const HAT: readonly Vec2[] = [
  [-0.0085, 0],
  [-0.005, 0.0085],
  [0.005, 0.0085],
  [0.0085, 0],
];

/** A hat section from one point to the next of `line`, each with the directions across it and away from the dish. */
function hat(line: readonly { foot: Vec3; across: Vec3; up: Vec3; along: number }[], height = 1): KitGeometry {
  const CREVICE = -0.7;
  const WORN = 0.8;
  const strips = HAT.slice(1).map(([x1, h1], i) => {
    const [x0, h0] = HAT[i];
    const length = Math.hypot(x1 - x0, (h1 - h0) * height);
    const [nx, nh] = [((h0 - h1) * height) / length, (x1 - x0) / length];
    return [[x0, h0], [x1, h1]].map(([x, h]) =>
      line.map(({ foot, across, up, along }): GridPoint => {
        const on = (k: number) => foot[k] + across[k] * x + up[k] * h * height;
        const n: Vec3 = [0, 1, 2].map((k) => across[k] * nx + up[k] * nh) as [number, number, number];
        return { p: [on(0), on(1), on(2)], n, uv: [along, x], edge: h ? WORN : CREVICE };
      }),
    );
  });
  return merge(strips.map((rows) => grid(rows)));
}

function onSheet(panel: Panel, x: number, y: number, along: number, turned: boolean) {
  const { elements: e } = panel.place(x, y, LIP_WIDTH, SHEET);
  const axis = (k: number): Vec3 => [e[k * 4], e[k * 4 + 1], e[k * 4 + 2]];
  return { foot: axis(3), across: axis(turned ? 1 : 0), up: axis(2), along };
}

const stringer = (panel: Panel, x: number, pieces: number): KitGeometry =>
  hat(evenly(pieces).map((y) => onSheet(panel, x, y, y * panel.height, false)));

/** In the widest panels one more runs across, over the others and still under the lips. */
const CROSS_RIB = { at: 0.5, height: 1.12 };
const crossRib = (panel: Panel, pieces: number): KitGeometry =>
  hat(
    evenly(pieces).map((x) => onSheet(panel, x, CROSS_RIB.at, x * panel.width, true)),
    CROSS_RIB.height,
  );

/** A row of rivets all round the lip, and one along either side of each hat section. */
function rivetsOf(panel: Panel, { rivetSides, rivetPitch }: Fineness): MergePart[] {
  const one = rivet(RIVET, rivetSides);
  const places: MergePart[] = [];
  const row = (from: Vec2, to: Vec2, inset: number, deep: number, length: number) => {
    const count = max(2, round(length / rivetPitch));
    for (let i = 0; i < count; i++) {
      const along = (i + 0.5) / count;
      places.push([one, panel.place(lerp(from[0], to[0], along), lerp(from[1], to[1], along), inset, deep)]);
    }
  };
  for (const { from, to } of EDGES) {
    row(from, to, LIP_WIDTH / 2, LIP, abs(to[0] - from[0]) ? panel.width : panel.height);
  }
  const BESIDE = 0.0125 / panel.width;
  for (const x of stringersOf(panel)) {
    for (const s of SIDES) {
      row([x + s * BESIDE, 0], [x + s * BESIDE, 1], LIP_WIDTH, SHEET, panel.height - 2 * LIP_WIDTH);
    }
  }
  return places;
}
