import * as THREE from 'three';
import {
  compose,
  merge,
  rod,
  stand,
  translate,
  type Assembly,
  type Detail,
  type MergePart,
  type Vec2,
  type Vec3,
} from '../../kit';
import { HINGE, behind, bentBar, hoop, onBack, pad, rise, rivet, spun } from './dishShape';
import { LIP, SHEET, STEP } from './panels';

// What carries a petal: a rib of two bars behind the joint in its middle, three
// bows across it with posts to the panels, and its piece of the rim.

const { cos, max, sin } = Math;

const SIDES = [-1, 1];
const BAYS = 6;
/** The rim's own circle, and how far under the edge of the face it lies. */
const RIM = { radius: 1.004, under: 0.004, r: 0.0115 };
/** The upper bar lies on the lips of the panels, the lower one so far below it at the hub. */
const UPPER = { r: 0.0085, deep: LIP + 0.0085 };
const LOWER = { r: 0.0095, from: 0.175 };
const WEB = 0.0055;
const BRACE = 0.004;
/** The bows, and the bays of the rib that they cross it between. */
const BOW = { r: 0.0065, at: [1, 3, 5] };
/** Where the rib begins behind the hub's edge, and where its two bars have come together. */
const RIB = { from: HINGE + 0.01, to: 0.955 };
/** Posts to the panels: from which bow, to which radius, and how far towards the petal's edge. */
const POSTS: readonly { bow: number; r: number; at: number }[] = [
  { bow: 3, r: 0.617, at: 0.3 },
  { bow: 5, r: 0.834, at: 0.5 },
];

interface Fineness {
  /** sides and lengths of the rim, and sides of the pieces that join it */
  rim: number;
  rimSteps: number;
  joint: number;
  /** pieces of a bar to a bay, and its sides; sides of the bars between the two */
  bay: number;
  bar: number;
  web: number;
  bow: number;
  bowSteps: number;
  /** sides of a flange between two bows */
  bowJoint: number;
  /** what is only seen from close by: bolts and nuts of the posts, sockets of the ribs, necks of the rim's flanges */
  fittings: boolean;
}
const FINENESS: Record<'full' | 'half', Fineness> = {
  full: { rim: 12, rimSteps: 10, joint: 12, bay: 2, bar: 8, web: 6, bow: 8, bowSteps: 5, bowJoint: 9, fittings: true },
  half: { rim: 7, rimSteps: 5, joint: 6, bay: 1, bar: 5, web: 3, bow: 4, bowSteps: 3, bowJoint: 4, fittings: false },
};

const radiusAt = (bay: number) => RIB.from + ((RIB.to - RIB.from) * bay) / BAYS;
/** How far the lower bar lies under the upper one. */
const depthAt = (bay: number) => LOWER.from * max(0, 1 - bay / BAYS) ** 1.2;
const upper = (bay: number) => behind(radiusAt(bay), 0, UPPER.deep);
const lower = (bay: number) => behind(radiusAt(bay), 0, UPPER.deep + depthAt(bay));
/** A point on a circle about the dish's axis. */
const onCircle = (radius: number, y: number, angle: number): Vec3 => [
  radius * cos(angle) - HINGE,
  y,
  radius * sin(angle),
];
const RIM_Y = rise(RIM.radius) - RIM.under;

/** Where the lower bar of a petal's rib begins, from the dish's axis: the hub has a seat for it there. */
export const SEAT = { r: lower(0)[0] + HINGE, y: lower(0)[1] };

export function addTruss(petal: Assembly, half: number, detail: Detail): void {
  const fineness = FINENESS[detail === 1 ? 'full' : 'half'];
  petal.add(merge(ribOf(fineness)), 'steel');
  petal.add(merge(bowsOf(half, fineness)), 'steel');
  petal.add(merge(postsOf(half, fineness)), 'steel');
  petal.add(merge(rimOf(half, fineness)), 'steel');
}

/** A sleeve round a bar of radius r, with broken edges. */
function sleeve(r: number, half: number, thick: number, sides: number) {
  const BREAK = 0.35 * thick;
  return spun(
    [
      [-half, r],
      [BREAK - half, r + thick],
      [half - BREAK, r + thick],
      [half, r],
    ],
    sides,
  );
}

function ribOf({ bay, bar, web, joint, fittings }: Fineness): MergePart[] {
  const along = Array.from({ length: BAYS * bay + 1 }, (_, i) => i / bay);
  const parts: MergePart[] = [
    // it ends in the middle of the rim's tube
    [bentBar([...along.map(upper), onCircle(RIM.radius, RIM_Y, 0)], UPPER.r, bar)],
    [bentBar(along.map(lower), LOWER.r, bar)],
  ];
  for (let j = 0; j < BAYS - 1; j++) {
    parts.push([rod(lower(j), upper(j + 1), WEB, web)]);
    if (j) parts.push([rod(upper(j), lower(j), WEB, web)]);
  }
  for (const j of BOW.at) {
    const [[x0, y0], [x1, y1]] = [lower(j - 0.1), lower(j + 0.1)];
    parts.push([sleeve(LOWER.r, 0.015, 0.0045, joint), stand(lower(j), [x1 - x0, y1 - y0, 0])]);
  }
  if (fittings) {
    // where the upper bar leaves the block of the petal's hinge
    const SOCKET = 0.3;
    const [[x0, y0], [x1, y1]] = [upper(0), upper(1)];
    const at: Vec3 = [x0 + (x1 - x0) * SOCKET, y0 + (y1 - y0) * SOCKET, 0];
    parts.push([sleeve(UPPER.r, 0.008, 0.005, joint), stand(at, [x1 - x0, y1 - y0, 0])]);
  }
  return parts;
}

/** The flange at the end of a bar of radius r, where the next petal's begins. It is the bar's closed end, too. */
function flange(r: number, wide: number, thick: number, sides: number, necked: boolean) {
  const OPEN = 0.001;
  const neck: Vec2[] = [
    [-OPEN - thick * 2.4, r],
    [-OPEN - thick, r + wide * 0.35],
  ];
  const plate: Vec2[] = [
    [-OPEN - thick, r + wide],
    [-OPEN, r + wide],
    [-OPEN, 0],
  ];
  return spun([...(necked ? neck : [[-OPEN - thick, r] as const]), ...plate], sides);
}

/** At an edge of the petal and looking out of it. */
function atEdge(half: number, s: number, radius: number, y: number): THREE.Matrix4 {
  const angle = s * half;
  return stand(onCircle(radius, y, angle), [-s * sin(angle), 0, s * cos(angle)]);
}

/** Three bows on the lower bar. They meet those of the next petals in small flanges, and carry the braces. */
function bowsOf(half: number, { web, bow, bowSteps, bowJoint }: Fineness): MergePart[] {
  const BRACED_AT = 0.84;
  const end = flange(BOW.r, 0.0055, 0.004, bowJoint, false);
  const parts: MergePart[] = [];
  for (const j of BOW.at) {
    const [x, y] = lower(j);
    const radius = x + HINGE;
    parts.push([hoop(radius, y, BOW.r, half, bowSteps, bow)]);
    for (const s of SIDES) {
      parts.push([end, atEdge(half, s, radius, y)]);
      if (j + 2 < BAYS) parts.push([rod(onCircle(radius, y, s * BRACED_AT * half), lower(j + 2), BRACE, web)]);
    }
  }
  return parts;
}

/** The rim's tube, flanged to the next petals', and the sleeve that the rib holds it by. Neither shows from afar. */
function rimOf(half: number, { rim, rimSteps, joint, fittings }: Fineness): MergePart[] {
  const end = flange(RIM.r, 0.005, 0.006, joint, fittings);
  return [
    [hoop(RIM.radius, RIM_Y, RIM.r, half, rimSteps, rim)],
    [sleeve(RIM.r, 0.02, 0.0036, joint), stand(onCircle(RIM.radius, RIM_Y, 0), [0, 0, 1])],
    ...SIDES.map((s): MergePart => [end, atEdge(half, s, RIM.radius, RIM_Y)]),
  ];
}

/** Posts from the bows to the panels, each on a bolted foot and with the nut that sets its length. */
function postsOf(half: number, { web, fittings }: Fineness): MergePart[] {
  const FOOT = { size: 0.032, thick: 0.007, bolt: 0.0032, bolts: 0.0105 };
  const NUT = { r: 0.0085, half: 0.007, from: 0.012 };
  const POST = 0.005;
  const foot = pad(FOOT.size, FOOT.size, STEP + FOOT.thick, 0.002);
  const bolt = rivet(FOOT.bolt, web);
  const nut = spun(
    [
      [-NUT.half, POST],
      [-NUT.half, NUT.r],
      [NUT.half, NUT.r],
      [NUT.half, POST],
    ],
    6,
  );
  const parts: MergePart[] = [];
  for (const { bow, r, at } of POSTS) {
    const [x, y] = lower(bow);
    for (const s of SIDES) {
      const angle = s * half * at;
      const base = onBack(r, angle, SHEET);
      parts.push([foot, onBack(r, angle, SHEET - STEP)]);
      const from = behind(r, angle, SHEET + FOOT.thick);
      const to = onCircle(x + HINGE, y, angle);
      parts.push([rod(from, to, POST, web)]);
      if (!fittings) continue;
      for (const a of SIDES) {
        for (const b of SIDES) parts.push([bolt, compose(base, translate(a * FOOT.bolts, b * FOOT.bolts, FOOT.thick))]);
      }
      const way = new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).normalize();
      const middle = way.clone().multiplyScalar(NUT.from).add(new THREE.Vector3(...from));
      parts.push([nut, stand(middle.toArray(), way.toArray())]);
    }
  }
  return parts;
}
