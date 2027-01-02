import type { Film, FilmFrame, FilmPlate, FilmPoint } from './film/types';
import { createSignal } from './filmPath';
import { landingMotion } from './landingMotion';

// The archive's plates on the page. The film knows which plate is under the
// pointer; one link (PlateLink.tsx) is moved over it, so a click, a middle
// click, "copy link" and the status bar are the browser's own. Written to the
// DOM directly, a frame at a time; plateLinkStyles.ts draws what is set here.

/** the plate the link is over, or was over last */
export const pickedPlate = createSignal<number | null>(null);
/** The plate whose link is being followed, for as long as the click is dealt with: a navigation that begins then is its. */
export const followedPlate = createSignal<number | null>(null);

/**
 * How long the film goes on after a click on a plate, in ms: until the camera is there. The next page never waits for
 * it, and usually comes sooner. After that the film stands still, as it does behind any other link.
 */
export const FLIGHT_MS = 700;

/** Between a plate and its label, in px. */
const GAP = 14;
/** What the label keeps clear of at the sides of the view, in px: the page's margin, and the rail with the stop control. */
const MARGIN = { left: 32, right: 88, bottom: 16 };

/** words, and whatever else there is to press */
const NOT_THE_PICTURE = '.act-track, a, button';

export interface PlatePointing {
  /** puts the link where the frame just drawn has the plate */
  show(plate: FilmFrame['plate']): void;
  dispose(): void;
}

interface Size {
  width: number;
  height: number;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

interface LabelPlace extends FilmPoint {
  side: 'under' | 'over';
  /** how far its line goes on, back to the plate's corner: not at all where the label had to move away from under it */
  lead: number;
}

/**
 * Where a label goes, in px of the view: under the near edge of its plate, or over the far one if there is no room, or
 * if what is under it `isTaken`.
 */
export function labelPlace({ corners }: Pick<FilmPlate, 'corners'>, view: Size, label: Size, isTaken = false): LabelPlace {
  const [farLeft, farRight, nearRight, nearLeft] = corners.map(({ x, y }) => ({
    x: x * view.width,
    y: y * view.height,
  }));
  const beside = (corner: FilmPoint, y: number, side: LabelPlace['side']): LabelPlace => {
    const x = clamp(corner.x, MARGIN.left, Math.max(MARGIN.left, view.width - MARGIN.right - label.width));
    const edge = side === 'under' ? y : y + label.height;
    return { x, y, side, lead: x === corner.x ? Math.abs(edge - corner.y) : 0 };
  };
  const under = Math.max(nearLeft.y, nearRight.y) + GAP;
  if (!isTaken && under + label.height <= view.height - MARGIN.bottom) return beside(nearLeft, under, 'under');
  return beside(farLeft, Math.min(farLeft.y, farRight.y) - GAP - label.height, 'over');
}

const percent = (value: number) => `${(value * 100).toFixed(3)}%`;
const px = (value: number) => `${value.toFixed(1)}px`;

export interface PlateFlight {
  /** a navigation has begun: sends the camera off if it is to a plate's report, and returns whether it is */
  begins(): boolean;
  /** the reader stayed after all */
  ends(): void;
}

/** The way to a plate that was clicked, for as long as the page takes to change. */
export function createPlateFlight(root: HTMLElement, film: () => Pick<Film, 'flyAt' | 'pause'> | null): PlateFlight {
  let landing: ReturnType<typeof setTimeout> | undefined;
  return {
    begins() {
      const plate = followedPlate.value;
      // who has stopped the motion is not flown about
      if (plate === null || landingMotion.paused || !film()) return false;
      film()?.flyAt(plate);
      root.toggleAttribute('data-flying', true);
      landing = setTimeout(() => film()?.pause(), FLIGHT_MS);
      return true;
    },
    ends() {
      if (!root.hasAttribute('data-flying')) return;
      clearTimeout(landing);
      root.removeAttribute('data-flying');
      film()?.flyAt(null);
    },
  };
}

/** Tells the film where the pointer is on its picture, and moves the link over the plate it answers with. */
export function createPlatePointing(
  root: HTMLElement,
  stage: HTMLElement,
  pointAt: (point: FilmPoint | null) => void,
): PlatePointing {
  const holder = root.querySelector<HTMLElement>('[data-plate-link]');
  const names = root.querySelector<HTMLElement>('[data-plate-names]');
  /** where the pointer is in the view, while it is over the picture */
  let pointer: FilmPoint | null = null;
  let point: FilmPoint | null = null;
  /** where it was when Escape put the label away: nothing is picked until it has moved from there */
  let dismissed: FilmPoint | null = null;
  /** the plates can be picked where the film is */
  let isLive = false;

  const tell = () => {
    let next: FilmPoint | null = null;
    if (isLive && pointer) {
      const { left, top, width, height } = stage.getBoundingClientRect();
      next = { x: (pointer.x - left) / width, y: (pointer.y - top) / height };
    }
    if (next === null && point === null) return;
    point = next;
    pointAt(next);
  };

  const isPicture = (target: EventTarget | null) =>
    target instanceof Element &&
    root.contains(target) &&
    (Boolean(holder?.contains(target)) || target.closest(NOT_THE_PICTURE) === null);

  // over as well as move: what is under a pointer that rests changes while the page scrolls
  const onPointer = ({ pointerType, target, clientX, clientY }: PointerEvent) => {
    if (dismissed?.x === clientX && dismissed.y === clientY) return;
    dismissed = null;
    pointer = pointerType !== 'touch' && isPicture(target) ? { x: clientX, y: clientY } : null;
    tell();
  };
  const onOut = ({ relatedTarget }: PointerEvent) => {
    // to another element, which has its own event, or out of the window
    if (relatedTarget) return;
    pointer = null;
    tell();
  };
  // a label that covers something can be put away without moving the pointer (WCAG 1.4.13)
  const onKey = ({ key }: KeyboardEvent) => {
    if (key !== 'Escape' || !pointer) return;
    dismissed = pointer;
    pointer = null;
    tell();
  };

  const place = (plate: FilmPlate) => {
    if (!holder) return;
    pickedPlate.set(plate.index);
    const { style } = holder;
    style.setProperty('--face', plate.corners.map(({ x, y }) => `${percent(x)} ${percent(y)}`).join(', '));
    if (point) {
      style.setProperty('--at-x', percent(point.x));
      style.setProperty('--at-y', percent(point.y));
    }
    // the label of a plate just picked comes with React's next commit; until then nothing is shown in its place
    const label = names?.querySelector<HTMLElement>(`[data-plate="${plate.index}"]`);
    if (!label) return;
    const view = { width: stage.offsetWidth, height: stage.offsetHeight };
    const size = { width: label.offsetWidth, height: label.offsetHeight };
    const { x, y, side, lead } = labelPlace(plate, view, size, label.dataset.below === 'taken');
    label.style.transform = `translate(${px(x)}, ${px(y)})`;
    label.style.setProperty('--lead', px(lead));
    label.dataset.placed = side;
  };

  const show: PlatePointing['show'] = (plate) => {
    const isPickable = plate !== undefined;
    if (isPickable !== isLive) {
      isLive = isPickable;
      root.toggleAttribute('data-plates', isLive);
      tell();
    }
    holder?.toggleAttribute('data-picked', Boolean(plate));
    if (plate) place(plate);
  };

  const listener = { passive: true } as const;
  window.addEventListener('pointermove', onPointer, listener);
  window.addEventListener('pointerover', onPointer, listener);
  window.addEventListener('pointerout', onOut, listener);
  window.addEventListener('keydown', onKey, listener);

  return {
    show,
    dispose() {
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerover', onPointer);
      window.removeEventListener('pointerout', onOut);
      window.removeEventListener('keydown', onKey);
      show(undefined);
      pickedPlate.set(null);
    },
  };
}
