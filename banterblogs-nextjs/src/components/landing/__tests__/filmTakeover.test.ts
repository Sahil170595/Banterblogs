import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Film } from '../film/types';
import { DRAW_BACK_MS, boxOf, takeOver } from '../filmTakeover';

const VIEW = { width: 1920, height: 934 };
const STILL = { width: 2160, height: 1266 };
const LAY = { scale: 1.22, x: 38, y: 2 };

const rect = (x: number, y: number, width: number, height: number) => new DOMRect(x, y, width, height);
const query = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const image = () => query<HTMLImageElement>('img');
const stage = () => query<HTMLElement>('.landing-stage');
const root = () => query<HTMLElement>('main');
/** the canvas's own; jsdom has no animations */
const animate = vi.fn((..._how: unknown[]) => ({}) as Animation);

function lay(frame: DOMRect, position = '', natural = STILL) {
  image().getBoundingClientRect = () => frame;
  image().style.objectPosition = position;
  Object.defineProperty(image(), 'naturalWidth', { value: natural.width, configurable: true });
  Object.defineProperty(image(), 'naturalHeight', { value: natural.height, configurable: true });
}

beforeEach(() => {
  document.body.innerHTML = '<main><div class="landing-stage"><canvas></canvas></div><div data-still="open"><img></div></main>';
  stage().getBoundingClientRect = () => rect(0, 0, VIEW.width, VIEW.height);
  query<HTMLCanvasElement>('canvas').animate = animate;
  lay(rect(0, 0, VIEW.width, VIEW.height));
});
afterEach(() => animate.mockClear());

describe('the whole picture of a still that fills its frame', () => {
  it('reaches beyond the frame on the sides that are cut', () => {
    const height = VIEW.width / (STILL.width / STILL.height);
    expect(boxOf(image(), stage())).toEqual({ x: 0, y: (VIEW.height - height) / 2, width: VIEW.width, height });
  });

  it('lies where the stylesheet puts it, and where the page has pushed it', () => {
    lay(rect(-10, -20, 800, 1200), '50% 0%');
    const box = boxOf(image(), stage())!;
    expect(box.height).toBeCloseTo(1200, 6);
    expect(box.y).toBeCloseTo(-20, 6);
    expect(box.x).toBeCloseTo(-10 + (800 - box.width) / 2, 6);
  });

  it('is unknown until it is loaded', () => {
    lay(rect(0, 0, VIEW.width, VIEW.height), '', { width: 0, height: 0 });
    expect(boxOf(image(), stage())).toBeNull();
  });
});

describe('taking over', () => {
  const film = (overStill?: Film['overStill']) => ({ overStill }) as Film;

  it('begins in the still’s frame and ends in the film’s own', () => {
    const overStill = vi.fn(() => LAY);
    expect(takeOver(root(), stage(), film(overStill), 'open', 0)).not.toBeNull();
    expect(overStill).toHaveBeenCalledWith(0, boxOf(image(), stage()));
    const [frames, timing] = animate.mock.calls[0];
    expect(frames).toEqual([{ transform: 'translate(38px, 2px) scale(1.22)' }, { transform: 'none' }]);
    expect(timing).toMatchObject({ duration: DRAW_BACK_MS });
  });

  it('only fades where the two have no frame in common, over the roll call’s names, and with a film that cannot say', () => {
    takeOver(root(), stage(), film(() => null), 'open', 0.5);
    query('[data-still]').setAttribute('data-still', 'gateway');
    takeOver(root(), stage(), film(() => LAY), 'gateway', 11.1);
    query('[data-still]').setAttribute('data-still', 'open');
    takeOver(root(), stage(), film(), 'open', 0);
    expect(animate).not.toHaveBeenCalled();
  });
});
