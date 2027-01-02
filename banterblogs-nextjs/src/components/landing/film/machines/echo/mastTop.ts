import {
  TAU,
  band,
  box,
  compose,
  merge,
  rod,
  rotate,
  stand,
  translate,
  turnY,
  type Assembly,
  type Detail,
  type Vec3,
} from '../../kit';
import { pin, spun } from './dishShape';

// The top of the mast: a deck on its four posts, the whip with its dipoles, and
// the spreaders that hold the stays off the mast.

const { PI, cos, sin } = Math;

/** The deck closes the posts of the lattice; what stands up here is bolted to it. */
const DECK = { y: 3.352, size: 0.62, thick: 0.018 };
const ON_DECK = DECK.y + DECK.thick / 2;
const WHIP = { foot: 3.35, top: 5.2, r: 0.034, tip: 0.007 };
const DIPOLES = { count: 7, from: 3.72, pitch: 0.18, half: 0.36, less: 0.035, r: 0.008 };
/** From the axis of the mast: where a spreader begins beside the cabinet, and where it ends. */
const SPREADER = { from: 0.368, to: 0.72, y: 3.36, r: 0.014 };
const CLAMPS = [0.385, 0.42];
const STAY = { from: 4.7, foot: -3.62, out: 0.8 };

export function addMastTop(body: Assembly, fine: Assembly, detail: Detail): void {
  const sides = detail === 1 ? 10 : 6;
  body.add(box(DECK.size, DECK.thick, DECK.size, 0.004), 'steel', translate(0, DECK.y, 0));
  // a broad bevel is as wide as the grain of the shadows, and they show as teeth on it
  body.add(box(0.5, 0.12, 0.5, 0.005), 'hull', translate(0, 3.4, 0));
  addWhip(body, sides);
  for (let i = 0; i < 4; i++) addSpreader(body, fine, ((i + 0.5) / 4) * TAU, sides);
  fine.add(box(0.045, 0.045, 0.045), 'lamp', translate(0, WHIP.top, 0));
  fine.add(box(0.045, 0.045, 0.045), 'lamp', translate(0, 3.5, 0.27));
}

function addWhip(body: Assembly, sides: number): void {
  body.add(rod([0, WHIP.foot, 0], [0, WHIP.top, 0], WHIP.r, sides, WHIP.tip), 'steel');
  // the lid of the pressure tube, which comes up through the cabinet, and the whip's socket on it
  const upright = rotate(-PI / 2);
  const lid = spun([[3.44, 0.12], [3.44, 0.132], [3.505, 0.132], [3.515, 0.122], [3.515, 0]], sides * 2);
  body.add(lid, 'dark', upright);
  body.add(band(WHIP.r - 0.004, 0.02, 0.05, { seg: sides * 2 }), 'steel', translate(0, 3.535, 0));
  for (let i = 0; i < DIPOLES.count; i++) {
    const at = translate(0, DIPOLES.from + i * DIPOLES.pitch, 0);
    const length = 2 * (DIPOLES.half - i * DIPOLES.less);
    body.add(pin(length, DIPOLES.r, sides), 'steel', compose(at, turnY(PI / 2)));
    body.add(box(0.062 - i * 0.005, 0.026, 0.05 - i * 0.004, 0.003), 'dark', at);
  }
}

/** One spreader: clamped to a corner of the deck, and a closed cap at its end that the stays go into. */
function addSpreader(body: Assembly, fine: Assembly, angle: number, sides: number): void {
  const [c, s] = [cos(angle), sin(angle)];
  const at = (out: number, y: number): Vec3 => [out * c, y, out * s];
  const length = SPREADER.to - SPREADER.from;
  const slope = (SPREADER.y - ON_DECK - SPREADER.r) / length;
  const along = (out: number) => stand(at(out, SPREADER.y - slope * (SPREADER.to - out)), [c, slope, s]);
  body.add(
    merge([
      [pin(length, SPREADER.r, sides), along(SPREADER.from + length / 2)],
      [pin(0.036, SPREADER.r + 0.005, sides), along(SPREADER.to)],
    ]),
    'steel',
  );
  for (const out of CLAMPS) {
    body.add(box(0.014, 0.036, 0.05, 0.003), 'dark', compose(turnY(-angle), translate(out, ON_DECK + 0.015, 0)));
  }
  fine.add(rod(at(0.03, STAY.from), at(SPREADER.to, SPREADER.y), 0.004, 4), 'steel');
  fine.add(rod(at(SPREADER.to, SPREADER.y), at(STAY.out, STAY.foot), 0.005, 4), 'steel');
}
