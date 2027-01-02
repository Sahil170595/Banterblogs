import * as THREE from 'three';
import { ACTS, actById, type ActId } from '../../acts';
import { CLEAR, railIn, type PageWindow } from '../../rollCallRoom';
import { SCENES } from '../acts';
import { timedAct } from './timeline';
import { composedHeight, isTall, type Fit } from './path';

// A machine stands beside the words of its act, and those are as large in a small
// window as in a large one. Where they would reach over it there, its picture is
// moved aside, and made smaller if it has no room for that. In a window that has
// room for both it is as it was composed. The acts say how far their machines
// and words reach (`beside` in acts/scene.ts).

const { max, min, tan } = Math;
const { clamp, degToRad, mapLinear } = THREE.MathUtils;

/** What the page has around an act's words in px, and the most of the window's width that words on the right take (actStyles.ts). */
const AROUND = { from: 768, left: 32, right: 88, narrow: 20 };
const MOST = 0.48;
/** The type of the names in px, and the hundredths of the window's width and height that it is between the two (--type-display-72 in landingStylesheet.ts). */
const TYPE = { least: 52, most: 72, vw: 4.4, svh: 13 };
/** px between a machine and the side of the window */
const MARGIN = 24;
/** A machine never gets smaller than this for its words: from there on they lie over it, on the shade they bring. */
const LEAST = 0.8;

const sideOf = (id: ActId) => (actById(id).captionSide === 'right' ? 'right' : 'left');

/** px from their side of the window to where an act's words end */
export function wordsBeside(id: ActId, { width, height, queried = width }: PageWindow): number {
  const beside = SCENES.find((scene) => scene.id === id)?.beside;
  if (!beside) throw new Error(`act "${id}" says nothing about its words`);
  const side = sideOf(id);
  const isNarrow = queried < AROUND.from;
  const type = min(clamp((TYPE.vw * queried) / 100, TYPE.least, TYPE.most), (TYPE.svh * height) / 100);
  // a straight line between the two, and not so many em: the typeface runs wider the larger it is. In a narrow window the
  // names are small, and the lines under them wider
  const name = beside.name && !isNarrow ? mapLinear(type, TYPE.least, TYPE.most, ...beside.name) : 0;
  const words = max(beside.words, name);
  return (isNarrow ? AROUND.narrow : AROUND[side]) + (side === 'right' ? min(words, MOST * width) : words);
}

/** How the picture of each machine that says something about it has to lie in a window of this size. */
export function fitsBeside(window: PageWindow): ReadonlyMap<ActId, Fit> {
  const fits = new Map<ActId, Fit>();
  const { width, height } = window;
  if (isTall(width / height)) return fits;
  for (const { id } of ACTS) {
    const { beside, camera } = timedAct(id).scene;
    const key = camera.landscape.find(({ fits: isFitted }) => isFitted);
    if (!beside || !key) continue;
    const half = tan(degToRad(key.fov) / 2);
    const isRight = sideOf(id) === 'right';
    // both ways from the middle of the window, towards the words and away from them
    const rail = railIn(window.queried ?? width);
    const [towards, away] = [
      { place: beside.towards, px: width / 2 - wordsBeside(id, window) - CLEAR },
      { place: beside.away, px: width / 2 - max(MARGIN, isRight ? 0 : rail) },
    ].map(({ place, px }) => {
      // it is moved by turning the lens, and what is far from the middle moves by more then: its place counts for less
      const more = 1 + (2 * half * place) ** 2;
      return { place: place / more, px: px / more };
    });
    const composed = composedHeight(window);
    const scale = min(1, max(LEAST, (towards.px + away.px) / (towards.place + away.place) / composed));
    const moved = max(0, towards.place * scale * composed - towards.px);
    if (scale < 1 || moved > 0) fits.set(id, { scale, x: ((isRight ? -1 : 1) * moved) / composed, y: 0 });
  }
  return fits;
}
