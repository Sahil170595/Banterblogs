import * as THREE from 'three';
import { CLEAR, HEADER, roomIn, type PageWindow } from '../../rollCallRoom';
import { gateway } from '../acts';
import { AS_COMPOSED, isTall, type Fit } from './path';

// The roll call is composed once for all wide windows (COMPOSED_FOR in path.ts).
// The page's words, its rail and its header are as large in a small window as in
// a large one, so there the same picture has to be smaller, or stand elsewhere, to
// keep clear of them. It is moved and scaled as a whole: machines, hole and stars.

const { abs, max, min, tan } = Math;

/** Half the height of what the lens takes in at a distance of one, in the composed picture. */
const COMPOSED_HALF = tan(THREE.MathUtils.degToRad(gateway.camera.landscape.find((key) => key.about === 'hole' && key.fits)?.fov ?? NaN) / 2);

/** px between a machine and the side of the window */
const MARGIN = 16;

/** A place in the composed picture, in its heights from its middle, and the px from the middle of the window it has to keep to one side of. */
type Bound = readonly [place: number, px: number];
interface Way {
  after: readonly Bound[];
  before: readonly Bound[];
}

/** The picture is moved by turning the lens. What is far from its middle moves by more then, so its bound counts for less. */
const bound = (place: number, px: number): Bound => {
  const more = 1 + (2 * COMPOSED_HALF * place) ** 2;
  return [place / more, px / more];
};
/** px to a height of the composed picture, at most, for everything to have room between its bounds */
const mostOf = ({ after, before }: Way) => min(...after.flatMap(([low, from]) => before.map(([high, to]) => (to - from) / (high - low))));
/** By how many px it is moved then: not at all, or as little as they let it. */
const movedBy = ({ after, before }: Way, scale: number) =>
  min(max(0, ...after.map(([place, px]) => px - place * scale)), ...before.map(([place, px]) => px - place * scale));

/** How the roll call has to lie in a window of this size, in px, for the page's words, header and rail to have their room. */
export function fitFor(window: PageWindow): Fit {
  const { width, height } = window;
  if (isTall(width / height)) return AS_COMPOSED;
  const { left, right, top, bottom, overWords, besideWords, name } = gateway.lineUp.outline;
  const { words, rail, name: reach } = roomIn(window);
  const [middle, centre] = [width / 2, height / 2];
  const across: Way = {
    after: [bound(left, MARGIN - middle)],
    before: [bound(right, middle - max(rail, MARGIN)), bound(besideWords, words.left - CLEAR - middle)],
  };
  const down: Way = {
    after: [bound(top, HEADER - centre)],
    before: [bound(bottom, centre - MARGIN), bound(overWords, words.top - CLEAR - centre)],
  };
  // the gateway's name comes nearest to the words, and passes to the left of them or over them
  const ways: readonly (readonly [Way, Way])[] = [
    [{ ...across, before: [...across.before, bound(name[0], words.left - CLEAR - reach.right - middle)] }, down],
    [across, { ...down, before: [...down.before, bound(name[1], words.top - CLEAR - reach.below - centre)] }],
  ];
  const fits = ways.map(([x, y]): Fit => {
    const scale = min(height, mostOf(x), mostOf(y));
    return { scale: scale / height, x: movedBy(x, scale) / height, y: movedBy(y, scale) / height };
  });
  // whichever leaves more of the picture as it was composed
  const changed = ({ scale, x, y }: Fit) => 1 - scale + abs(x) + abs(y);
  return fits.reduce((best, fit) => (changed(fit) < changed(best) ? fit : best));
}
