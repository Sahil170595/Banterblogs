import {
  circle,
  compose,
  merge,
  moveOutline,
  outline,
  polygon,
  rotate,
  roundRect,
  slab,
  translate,
  type Assembly,
  type CornerSpec,
  type Detail,
  type KitGeometry,
  type MergePart,
  type Vec2,
} from '../../kit';
import { cutPlate, onBack, pad, pin, rivet } from './dishShape';
import { LIP, SHEET, STEP } from './panels';

// What holds an open petal to the next: a strap that is hinged to the one and
// hooked over a bar on the other. Pin and bar stand between cheeks, on plates
// that are bolted to the lips of the panels. In here the joint between the two
// petals is x = 0, the rim is towards +Y, and +Z looks away from the dish.

const { PI, cos, sin } = Math;

const SIDES = [-1, 1];
/** Radius at which the latches sit. */
const AT = 0.925;
const PLATE = { x: 0.0275, width: 0.036, height: 0.058, thick: 0.005 };
const TOP = LIP + PLATE.thick;
/** The strap's pin and the bar it is hooked over: height, radius, and that of the strap's eye round it. */
const PIN = { z: TOP + 0.0125, r: 0.0042, eye: 0.0088 };
const CHEEK = { y: 0.0175, thick: 0.0045, foot: 0.0115, round: 0.0085 };
const STRAP = { wide: 0.028, thick: 0.0055 };
/** Lays something that stands along +Z along the joint. */
const ALONG = rotate(PI / 2);

export function addLatches(petal: Assembly, half: number, detail: Detail): void {
  const isFull = detail === 1;
  const length = 2 * (CHEEK.y + CHEEK.thick) + 0.004;
  // the petal has x > 0 at its one edge, and x < 0 at the other
  for (const s of SIDES) {
    const parts = plateOn(s * PLATE.x, isFull);
    for (const y of [-CHEEK.y, CHEEK.y + CHEEK.thick]) {
      parts.push([cheek(isFull), compose(translate(s * PLATE.x, y, 0), ALONG)]);
    }
    parts.push([pin(length, PIN.r, isFull ? 8 : 5), compose(translate(s * PLATE.x, 0, PIN.z), ALONG)]);
    petal.add(merge(parts), 'steel', onBack(AT, s * half));
  }
  petal.add(strap(isFull), 'copper', onBack(AT, half));
}

/** A plate on the lip and its bolts. It reaches past the lip, on a block that fills the panel under it. */
function plateOn(x: number, isFull: boolean): MergePart[] {
  const BOLT = { r: 0.0036, x: 0.0125, y: 0.0225 };
  const BLOCK = { off: 0.006, width: 0.022, height: 0.052 };
  const bolt = rivet(BOLT.r, isFull ? 6 : 4);
  return [
    [pad(PLATE.width, PLATE.height, STEP + PLATE.thick, 0.0015), translate(x, 0, LIP - STEP)],
    [pad(BLOCK.width, BLOCK.height, LIP - SHEET, 0), translate(x + Math.sign(x) * BLOCK.off, 0, SHEET - STEP)],
    ...SIDES.flatMap((a) =>
      SIDES.map((b): MergePart => [bolt, translate(x + a * BOLT.x, b * BOLT.y, TOP)]),
    ),
  ];
}

/** One of the two cheeks that hold a pin, upright in the plane z = 0 with its foot on the plate. */
function cheek(isFull: boolean): KitGeometry {
  const steps = isFull ? 6 : 2;
  const head = Array.from({ length: steps + 1 }, (_, i): Vec2 => {
    const angle = (i / steps) * PI;
    return [CHEEK.round * cos(angle), PIN.z + CHEEK.round * sin(angle)];
  });
  return cutPlate([[-CHEEK.foot, TOP], [CHEEK.foot, TOP], ...head], CHEEK.thick, 0, true);
}

/** The strap: an eye round the pin and one over the bar, a tapered plate with a slot on both, and a handle. */
function strap(isFull: boolean): KitGeometry {
  const FILLET = 0.005;
  const shape: readonly CornerSpec[] = [
    [-0.0365, -0.0095, FILLET],
    [0.02, -STRAP.wide / 2, FILLET],
    [0.036, -STRAP.wide / 2, FILLET],
    [0.056, -0.0075, FILLET],
    [0.056, 0.0075, FILLET],
    [0.036, STRAP.wide / 2, FILLET],
    [0.02, STRAP.wide / 2, FILLET],
    [-0.0365, 0.0095, FILLET],
  ];
  const slot = moveOutline(roundRect(0.03, 0.0064, 0.0031, { seg: 2 }), -0.003);
  const hole = circle(0.0034, 8, 0.046);
  const plate = slab(isFull ? outline(shape, { seg: 2 }) : polygon(shape), STRAP.thick, 0.0014, {
    holes: isFull ? [slot, hole] : [],
    back: false,
  });
  const eye = pin(STRAP.wide, PIN.eye, isFull ? 12 : 6);
  const seats = SIDES.map((s): MergePart => [eye, compose(translate(s * PLATE.x, 0, PIN.z), ALONG)]);
  const made = merge([[plate, translate(0, 0, PIN.z + PIN.eye - 0.002)], ...seats]);
  return plain(made);
}

/** Brushed too finely to be seen: on something as small as this the lines would look like the grain of wood. */
function plain(geometry: KitGeometry): KitGeometry {
  const FINER = 7;
  const { uv } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * FINER, uv.getY(i) * FINER);
  return geometry;
}
