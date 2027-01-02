import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CORE_ID, ECOSYSTEM_SYSTEMS, type SystemId } from '@/lib/ecosystem';
import { actById } from '../../acts';
import { besideMachine, roomFor } from '../../filmRollCall';
import { ROLL_ROLES } from '../../rollCallCopy';
import { roomIn } from '../../rollCallRoom';
import { fitFor } from '../engine/fit';
import { labelsAt } from '../engine/labels';
import type { Rig } from '../kit';
import { eachPoint, filmOf, standInRigs } from './standInRigs';

// Five of the nine have no second line under their name. Here each is given one
// of twenty letters, to see where the picture has room for it: clear of every
// machine, every other name, the hole, the words and the sides.

/** letters, and the px that one takes in either line: small windows have the smaller type */
const A_LINE = 20;
const LETTER = { small: { name: 7.1, role: 6.2 }, large: { name: 7.9, role: 6.8 }, from: 1280 };
/** px from the middle of the name: its own letters, and those of the line under it */
const LINES = { name: [-9, 9], role: [11, 29] } as const;
/** The words of an upright window, in px from its bottom left corner. */
const UPRIGHT_WORDS = { left: 32, right: 460, height: 260 };
/** points of a machine in a line's box: fewer are the end of an antenna between two letters */
const A_FEW = 60;

const ROOM = [[940, 700], [1024, 700], [1024, 768], [1100, 800], [1180, 820], [1280, 720], [1280, 960], [1366, 768], [1440, 900], [1536, 730], [1659, 700], [1920, 1080], [2560, 1080], [768, 1024], [820, 1180], [1080, 1920]] as const;
/** In these, lines under the three at the upper right would run into each other or into the workshop: give them none there. */
const NO_ROOM = [[768, 520], [820, 700], [800, 810], [900, 700], [1280, 600], [1280, 640], [1920, 540]] as const;
const THE_THREE: readonly SystemId[] = ['banterhearts', 'project-wyvern', 'this-site'];

type Box = readonly [left: number, top: number, right: number, bottom: number];
const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

let rigs = new Map<SystemId, Rig>();
beforeAll(() => {
  rigs = standInRigs();
});

/** who has a name or a second line that something is in the way of */
function crowdedIn(width: number, height: number): Set<SystemId> {
  const aspect = width / height;
  const { rest } = actById('gateway');
  const { camera, toCore, disc } = filmOf(rigs, [width, height], fitFor({ width, height }))(rest);
  const { words, rail } = roomIn({ width, height });
  const heading = aspect < 0.8 ? { left: UPRIGHT_WORDS.left, right: UPRIGHT_WORDS.right, top: height - UPRIGHT_WORDS.height, bottom: height } : { ...words, right: width, bottom: height };
  const letter = width < LETTER.from ? LETTER.small : LETTER.large;
  const labels = labelsAt(rest, rigs, camera, aspect, toCore);
  const core = labels.find(({ id }) => id === CORE_ID);
  if (!core) throw new Error('the core has no name');
  const black = ((Math.tan(disc) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * height) / 2;

  const crowded = new Set<SystemId>();
  const lines: [SystemId, Box][] = [];
  for (const { id, name: letters } of ECOSYSTEM_SYSTEMS) {
    const label = labels.find((one) => one.id === id);
    if (!label) throw new Error(`${id} has no name`);
    const size = { width: letters.length * letter.name, roleWidth: (ROLL_ROLES[id]?.length ?? A_LINE) * letter.role };
    const { name, align } = besideMachine({ x: label.x * width, y: label.y * height }, label.lead, { ...size, view: width, rail });
    const { up, shown } = roomFor(name, size, heading, height);
    if (shown < 1) crowded.add(id);
    const left = name.x - size.width / 2;
    const under = left + (size.width - size.roleWidth) * align;
    const [from, to] = [LINES.name, LINES.role].map((line) => line.map((y) => name.y - up + y));
    lines.push([id, [left, from[0], left + size.width, from[1]]], [id, [under, to[0], under + size.roleWidth, to[1]]]);
  }
  for (const [id, box] of lines) {
    const [across, down] = [THREE.MathUtils.clamp(core.x * width, box[0], box[2]), THREE.MathUtils.clamp(core.y * height, box[1], box[3])];
    const inHole = Math.hypot(across - core.x * width, down - core.y * height) < black;
    if (inHole || box[0] < 0 || box[2] > width - rail || lines.some(([other, its]) => other !== id && meet(box, its))) crowded.add(id);
  }
  for (const rig of rigs.values()) {
    const inBox = lines.map(() => 0);
    eachPoint(rig.root, (point) => {
      const { x, y } = point.project(camera);
      const [across, down] = [((x + 1) / 2) * width, ((1 - y) / 2) * height];
      lines.forEach(([, box], i) => (inBox[i] += Number(across > box[0] && across < box[2] && down > box[1] && down < box[3])));
    });
    lines.forEach(([id], i) => inBox[i] > A_FEW && crowded.add(id));
  }
  return crowded;
}

describe('a second line of twenty letters under every name', () => {
  it.each(ROOM)('has room at %i x %i', (width, height) => {
    expect([...crowdedIn(width, height)]).toEqual([]);
  });

  it.each(NO_ROOM)('has none for the three at the upper right at %i x %i', (width, height) => {
    expect([...crowdedIn(width, height)].some((id) => THE_THREE.includes(id))).toBe(true);
  });
});
