import type { ActId } from './acts';
import type { Film, FilmBox } from './film/types';

// The film takes over from the still in the still's own frame, and draws back
// to its own from there. The still is cut to fill the window, so in most
// windows the same picture is larger in it, by up to a half.

/** ms; the fade is over in the first half of it, while the canvas has hardly moved */
export const DRAW_BACK_MS = 2000;
const EASING = 'cubic-bezier(0.65, 0, 0.35, 1)';
const PERCENT = 100;
const MIDDLE = 50;

/** The whole picture of an image that is cut to fill its box (object-fit: cover), from the stage's corner. Null before it is loaded. */
export function boxOf(image: HTMLImageElement, stage: HTMLElement): FilmBox | null {
  const { naturalWidth, naturalHeight } = image;
  const frame = image.getBoundingClientRect();
  if (!naturalWidth || !naturalHeight || !frame.width || !frame.height) return null;
  const corner = stage.getBoundingClientRect();
  const scale = Math.max(frame.width / naturalWidth, frame.height / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  const [across = MIDDLE, down = MIDDLE] = getComputedStyle(image)
    .objectPosition.split(' ')
    .map((part) => (part ? parseFloat(part) : MIDDLE));
  return {
    x: frame.left - corner.left + ((frame.width - width) * across) / PERCENT,
    y: frame.top - corner.top + ((frame.height - height) * down) / PERCENT,
    width,
    height,
  };
}

/** Lays the film's canvas over the act's still, from where it draws back by itself. Null where the two have no frame in common. */
export function takeOver(root: HTMLElement, stage: HTMLElement, film: Film, act: ActId, u: number): Animation | null {
  // the names of the roll call stand on the stage: they would wait beside their machines
  if (act === 'gateway') return null;
  const canvas = stage.querySelector('canvas');
  const image = root.querySelector<HTMLImageElement>(`[data-still="${act}"] img`);
  const box = image && boxOf(image, stage);
  const lay = box && film.overStill?.(u, box);
  if (!canvas || !lay) return null;
  const from = `translate(${lay.x}px, ${lay.y}px) scale(${lay.scale})`;
  return canvas.animate([{ transform: from }, { transform: 'none' }], { duration: DRAW_BACK_MS, easing: EASING });
}
