import * as THREE from 'three';
import { grid, sector, slab, type Assembly, type GridPoint, type Vec2, type Vec3 } from '../../kit';

// What tells one gate from the next: its name, in light, on a dark plate on the
// face that the lens comes up to. The letters are flat strokes of geometry, so
// they are as sharp close by as far off, and need no texture of their own.

const { cos, hypot, sin } = Math;

/** The planner's gates in order, as the site words them (actCopy.ts, FIVE_GATES: a test compares the two). */
export const GATE_NAMES = ['VRAM', 'Quality', 'Safety', 'Latency', 'Budget'] as const;

/** A letter in strokes, on a grid of units: as wide as it says, six high. */
interface Glyph {
  width: number;
  strokes: readonly (readonly Vec2[])[];
}
const TALL = 6;
const GLYPHS: Readonly<Record<string, Glyph>> = {
  A: { width: 4.4, strokes: [[[0, 0], [2.2, 6], [4.4, 0]], [[0.8, 2], [3.6, 2]]] },
  B: {
    width: 4,
    strokes: [[[3, 3], [4, 4], [4, 5], [3, 6], [0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]]],
  },
  C: { width: 4, strokes: [[[4, 4.8], [2.9, 6], [1.1, 6], [0, 4.9], [0, 1.1], [1.1, 0], [2.9, 0], [4, 1.2]]] },
  D: { width: 4, strokes: [[[0, 0], [0, 6], [2.5, 6], [4, 4.5], [4, 1.5], [2.5, 0], [0, 0]]] },
  E: { width: 3.6, strokes: [[[3.6, 6], [0, 6], [0, 0], [3.6, 0]], [[0, 3], [3, 3]]] },
  F: { width: 3.6, strokes: [[[3.6, 6], [0, 6], [0, 0]], [[0, 3], [3, 3]]] },
  G: { width: 4, strokes: [[[4, 4.8], [2.9, 6], [1.1, 6], [0, 4.9], [0, 1.1], [1.1, 0], [2.9, 0], [4, 1.1], [4, 2.9], [2.3, 2.9]]] },
  I: { width: 0, strokes: [[[0, 0], [0, 6]]] },
  L: { width: 3.4, strokes: [[[0, 6], [0, 0], [3.4, 0]]] },
  M: { width: 4.8, strokes: [[[0, 0], [0, 6], [2.4, 2.2], [4.8, 6], [4.8, 0]]] },
  N: { width: 4, strokes: [[[0, 0], [0, 6], [4, 0], [4, 6]]] },
  Q: {
    width: 4,
    strokes: [[[1.1, 0], [0, 1.1], [0, 4.9], [1.1, 6], [2.9, 6], [4, 4.9], [4, 1.1], [2.9, 0], [1.1, 0]], [[2.3, 1.7], [4.3, -0.4]]],
  },
  R: { width: 4, strokes: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[2, 3], [4, 0]]] },
  S: {
    width: 4,
    strokes: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 4], [1, 3], [3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  },
  T: { width: 4, strokes: [[[0, 6], [4, 6]], [[2, 6], [2, 0]]] },
  U: { width: 4, strokes: [[[0, 6], [0, 1.1], [1.1, 0], [2.9, 0], [4, 1.1], [4, 6]]] },
  V: { width: 4.4, strokes: [[[0, 6], [2.2, 0], [4.4, 6]]] },
  Y: { width: 4.4, strokes: [[[0, 6], [2.2, 2.8], [4.4, 6]], [[2.2, 2.8], [2.2, 0]]] },
};

/** The plate lies on the armour between two radii and is so far round to either side; its middle is half way between up and right. */
const PLATE = { inner: 1.1, outer: 1.42, half: 0.36, thick: 0.045, round: 0.025 };
const AT = Math.PI / 4;
/** Height of a letter, from one to the next, and the width of its strokes. The word stands on this radius. */
const LETTER = { height: 0.135, apart: 0.047, stroke: 0.0185, radius: 1.195 };
const UNIT = LETTER.height / TALL;
/** Off the plate, so that the two never fight over a pixel. */
const ABOVE = 0.004;

const OUTWARD: Vec3 = [0, 0, 1];

/** A line of even width through these points, its corners cut to a mitre. */
function stroke(points: readonly Vec2[], width: number) {
  const direction = ([x0, y0]: Vec2, [x1, y1]: Vec2): Vec2 => {
    const length = hypot(x1 - x0, y1 - y0);
    return [(x1 - x0) / length, (y1 - y0) / length];
  };
  const isClosed = points[0].join() === points[points.length - 1].join();
  const edges = points.slice(1).map((point, i) => direction(points[i], point));
  const last = edges.length - 1;
  const rows = [1, -1].map((side) =>
    points.map(([x, y], i): GridPoint => {
      const before = edges[i - 1] ?? (isClosed ? edges[last] : edges[0]);
      const after = edges[i] ?? (isClosed ? edges[0] : edges[last]);
      const across: Vec2 = [-before[1] - after[1], before[0] + after[0]];
      // as long as it takes for both sides of the corner to keep their width
      const reach = (side * width) / (across[0] * -before[1] + across[1] * before[0]) / 2;
      return { p: [x + across[0] * reach, y + across[1] * reach, 0], n: OUTWARD };
    }),
  );
  return grid(rows);
}

/** As wide as a word is, from the first stroke's middle to the last's. */
const widthOf = (word: string) =>
  [...word].reduce((sum, letter) => sum + GLYPHS[letter].width * UNIT, 0) + (word.length - 1) * LETTER.apart;

/** Right, up, and towards whoever comes along +X: the frame of a gate's face, `x` along the track. */
const onFace = (x: number) =>
  new THREE.Matrix4()
    .makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0))
    .setPosition(x, 0, 0);

/** The plate, and the name that runs round on it. `face` is how far the armour of this gate stands out from its middle. */
export function addSign(sign: Assembly, name: string, face: number): void {
  const { inner, outer, half, thick, round } = PLATE;
  // sector() counts from +X to the left, and the plate is turned to the right of straight up
  const plate = slab(sector(inner, outer, Math.PI / 2 - AT - half, Math.PI / 2 - AT + half, { r: round, seg: 12 }), thick, 0.006);
  sign.add(plate, 'slab', onFace(-face));
  const word = name.toUpperCase();
  const front = onFace(-face - thick - ABOVE);
  let along = -widthOf(word) / 2;
  for (const letter of word) {
    const { width, strokes } = GLYPHS[letter];
    const angle = AT + (along + (width * UNIT) / 2) / (LETTER.radius + LETTER.height / 2);
    const place = new THREE.Matrix4()
      .makeRotationZ(-angle)
      .setPosition(LETTER.radius * sin(angle), LETTER.radius * cos(angle), 0)
      .premultiply(front);
    for (const points of strokes) {
      const scaled = points.map(([x, y]): Vec2 => [(x - width / 2) * UNIT, y * UNIT]);
      sign.add(stroke(scaled, LETTER.stroke), 'lamp', place);
    }
    along += width * UNIT + LETTER.apart;
  }
}
