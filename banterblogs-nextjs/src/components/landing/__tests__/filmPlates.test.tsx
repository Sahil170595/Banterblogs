import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLATES_AROUND } from '../film/layouts';
import type { FilmPlate } from '../film/types';
import { filmFacts, reportAddresses } from '../filmFacts';
import { FLIGHT_MS, createPlateFlight, createPlatePointing, followedPlate, labelPlace, pickedPlate } from '../filmPlates';
import { setMotionPaused } from '../landingMotion';
import { PlateLink } from '../PlateLink';

vi.mock('next/navigation', async (load) => ({ ...(await load<object>()), useRouter: () => ({}) }));

const VIEW = { width: 1000, height: 500 };
const plateAt = (index: number, left: number, top: number, size = 0.1): FilmPlate => ({
  index,
  corners: [
    { x: left, y: top },
    { x: left + size, y: top },
    { x: left + size, y: top + size },
    { x: left, y: top + size },
  ],
});

/** The landing as the plates know it: the picture, some words with a link, a control, and the header outside it. */
function landing() {
  const { container } = render(
    <>
      <header>Header</header>
      <main className="landing">
        <div className="landing-stage" />
        <PlateLink reports={filmFacts().reports} addresses={reportAddresses()} />
        <section className="act-track">
          <p>Words</p>
        </section>
        <button type="button">Stop</button>
      </main>
    </>,
  );
  const find = (selector: string) => container.querySelector<HTMLElement>(selector)!;
  const [root, stage] = [find('.landing'), find('.landing-stage')];
  stage.getBoundingClientRect = () => ({ left: 0, top: 0, ...VIEW }) as DOMRect;
  Object.defineProperties(stage, { offsetWidth: { value: VIEW.width }, offsetHeight: { value: VIEW.height } });
  const pointAt = vi.fn();
  const plates = createPlatePointing(root, stage, pointAt);
  return { container, find, root, stage, pointAt, plates, show: (plate?: FilmPlate | null) => act(() => plates.show(plate)) };
}

const move = (over: Element, clientX = 250, clientY = 100, pointerType = 'mouse') =>
  fireEvent(over, Object.assign(new MouseEvent('pointermove', { bubbles: true, clientX, clientY }), { pointerType }));

beforeEach(() => {
  pickedPlate.set(null);
  followedPlate.set(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the pointer over the picture', () => {
  it('is told to the film once plates can be picked, as a share of the picture', () => {
    const { stage, pointAt, show } = landing();
    move(stage);
    expect(pointAt).not.toHaveBeenCalled();
    show(null);
    expect(pointAt).toHaveBeenLastCalledWith({ x: 0.25, y: 0.2 });
    move(stage, 500, 250);
    expect(pointAt).toHaveBeenLastCalledWith({ x: 0.5, y: 0.5 });
    show(undefined);
    expect(pointAt).toHaveBeenLastCalledWith(null);
  });

  it.each([
    ['the words', '.act-track p'],
    ['a control', 'button'],
    ['the header', 'header'],
  ])('is not over a plate while it is over %s', (_, selector) => {
    const { stage, find, pointAt, show } = landing();
    show(null);
    move(stage);
    move(find(selector));
    expect(pointAt).toHaveBeenLastCalledWith(null);
  });

  it('stays on the plate when it is the link that is under it', () => {
    const { find, pointAt, show } = landing();
    show(plateAt(3, 0.2, 0.1));
    move(find('.plate-face'));
    expect(pointAt).toHaveBeenLastCalledWith({ x: 0.25, y: 0.2 });
  });

  it('is told of too where it rests and the page moves on under it', () => {
    const { stage, find, pointAt, show } = landing();
    show(null);
    move(stage);
    fireEvent(find('.act-track p'), Object.assign(new MouseEvent('pointerover', { bubbles: true, clientX: 250, clientY: 100 }), { pointerType: 'mouse' }));
    expect(pointAt).toHaveBeenLastCalledWith(null);
  });

  it('is no finger, and is gone once it has left the window', () => {
    const { stage, pointAt, show } = landing();
    show(null);
    move(stage, 250, 100, 'touch');
    expect(pointAt).not.toHaveBeenCalled();
    move(stage);
    fireEvent(stage, new MouseEvent('pointerout', { bubbles: true, relatedTarget: null }));
    expect(pointAt).toHaveBeenLastCalledWith(null);
  });

  it('is let go of by Escape, until it moves again', () => {
    const { stage, pointAt, show } = landing();
    show(null);
    move(stage);
    fireEvent.keyDown(document.body, { key: 'a' });
    expect(pointAt).toHaveBeenLastCalledWith({ x: 0.25, y: 0.2 });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(pointAt).toHaveBeenLastCalledWith(null);
    // the link that was under it goes, and the browser says what is under it now
    fireEvent(stage, Object.assign(new MouseEvent('pointerover', { bubbles: true, clientX: 250, clientY: 100 }), { pointerType: 'mouse' }));
    expect(pointAt).toHaveBeenLastCalledWith(null);
    move(stage, 251, 100);
    expect(pointAt).toHaveBeenLastCalledWith({ x: 0.251, y: 0.2 });
  });

  it('is heard no more after the film', () => {
    const { root, stage, pointAt, plates, show } = landing();
    show(null);
    expect(root.hasAttribute('data-plates')).toBe(true);
    act(() => plates.dispose());
    expect(root.hasAttribute('data-plates')).toBe(false);
    pointAt.mockClear();
    move(stage);
    expect(pointAt).not.toHaveBeenCalled();
  });
});

describe('the link over a plate', () => {
  it('leads to the report of that plate and names it, and moves on with the pointer', () => {
    const { container, find, show } = landing();
    expect(container.querySelector('.plate-link a')).toBeNull();
    show(plateAt(47, 0.2, 0.1));
    expect(find('.plate-link a').getAttribute('href')).toBe('/reports/technical-report-152');
    expect(find('.plate-label').textContent).toBe('TR152The Serving-State Safety Factorial (v2 Local Expansion)');
    show(plateAt(0, 0.4, 0.1));
    expect(container.querySelectorAll('.plate-link a')).toHaveLength(1);
    expect(find('.plate-label').textContent).toMatch(/^Phase 0/);
  });

  it('has its name over the plate where that would be over someone', () => {
    const { find, show } = landing();
    const nearest = filmFacts().reports.length - PLATES_AROUND;
    show(plateAt(nearest, 0.2, 0.3));
    show(plateAt(nearest, 0.2, 0.3));
    expect(find('.plate-label').dataset.placed).toBe('under');
    show(plateAt(nearest - 1, 0.2, 0.3));
    show(plateAt(nearest - 1, 0.2, 0.3));
    expect(find('.plate-label').dataset.placed).toBe('over');
  });

  it('can be pressed only while a plate is picked, where the plate is seen', () => {
    const { find, show } = landing();
    show(plateAt(5, 0.2, 0.1));
    expect(find('.plate-link').hasAttribute('data-picked')).toBe(true);
    expect(find('.plate-link').style.getPropertyValue('--face')).toBe(
      '20.000% 10.000%, 30.000% 10.000%, 30.000% 20.000%, 20.000% 20.000%',
    );
    show(null);
    expect(find('.plate-link').hasAttribute('data-picked')).toBe(false);
  });

  it('is no stop for the keyboard and is not read out', () => {
    const { find, show } = landing();
    show(plateAt(5, 0.2, 0.1));
    expect(find('.plate-link a').tabIndex).toBe(-1);
    for (const layer of ['.plate-link', '.plate-names']) expect(find(layer).getAttribute('aria-hidden'), layer).toBe('true');
    // a press leaves the focus where it was, but the middle button still opens a tab
    expect(fireEvent.mouseDown(find('.plate-link a'))).toBe(false);
    expect(fireEvent.mouseDown(find('.plate-link a'), { button: 1 })).toBe(true);
  });

  it('is the one being followed only while its click is dealt with', () => {
    const { find, show } = landing();
    show(plateAt(5, 0.2, 0.1));
    const during: (number | null)[] = [];
    find('.plate-link a').addEventListener('click', (event) => {
      event.preventDefault();
      during.push(followedPlate.value);
    });
    fireEvent.click(find('.plate-link a'));
    expect(during).toEqual([5]);
    expect(followedPlate.value).toBeNull();
  });
});

describe('a label', () => {
  const label = { width: 280, height: 60 };

  it('goes under its plate, or over it where the view ends', () => {
    const under = labelPlace(plateAt(0, 0.2, 0.3), VIEW, label);
    expect(under.x).toBe(200);
    expect(under.side).toBe('under');
    // its line ends at the corner of the plate, which is at 200
    expect(under.y - under.lead).toBeCloseTo(200, 6);
    const over = labelPlace(plateAt(0, 0.2, 0.8), VIEW, label);
    expect(over.side).toBe('over');
    expect(over.y + label.height + over.lead).toBeCloseTo(400, 6);
    expect(over.lead).toBeGreaterThan(0);
  });

  it('goes over its plate where someone stands in front of it, though there is room below', () => {
    expect(labelPlace(plateAt(0, 0.2, 0.3), VIEW, label, true).side).toBe('over');

    // the person is on the nearest row, so that is what the row behind it has in front of it
    const { reports } = filmFacts();
    render(<PlateLink reports={reports} addresses={reportAddresses()} />);
    const inTheWay = reports.flatMap((_, index) => {
      act(() => pickedPlate.set(index));
      return document.querySelector<HTMLElement>('.plate-label')?.dataset.below === 'taken' ? [index] : [];
    });
    const nearest = reports.length - PLATES_AROUND;
    expect(inTheWay).toEqual(Array.from({ length: PLATES_AROUND }, (_, i) => nearest - PLATES_AROUND + i));
  });

  it('stays in the view and off the rail, without a line to a corner it is not at', () => {
    const left = labelPlace(plateAt(0, -0.05, 0.3), VIEW, label);
    const right = labelPlace(plateAt(0, 0.95, 0.3), VIEW, label);
    expect(left.x).toBeGreaterThanOrEqual(0);
    expect(right.x + label.width).toBeLessThanOrEqual(VIEW.width - 80);
    expect([left.lead, right.lead]).toEqual([0, 0]);
  });
});

describe('the flight to a plate', () => {
  const flight = () => {
    vi.useFakeTimers();
    const film = { flyAt: vi.fn(), pause: vi.fn() };
    const root = document.createElement('div');
    return { film, root, ...createPlateFlight(root, () => film) };
  };

  it('is made for a click on a plate and for no other link', () => {
    const { film, root, begins } = flight();
    expect(begins()).toBe(false);
    expect(film.flyAt).not.toHaveBeenCalled();
    followedPlate.set(12);
    expect(begins()).toBe(true);
    expect(film.flyAt).toHaveBeenCalledWith(12);
    expect(root.hasAttribute('data-flying')).toBe(true);
  });

  it('is not made for who has stopped the motion', () => {
    const { film, begins } = flight();
    setMotionPaused(true);
    followedPlate.set(12);
    expect(begins()).toBe(false);
    expect(film.flyAt).not.toHaveBeenCalled();
    setMotionPaused(false);
  });

  it('ends with the film standing still, if the next page has not come by then', () => {
    const { film, begins } = flight();
    followedPlate.set(12);
    begins();
    vi.advanceTimersByTime(FLIGHT_MS - 1);
    expect(film.pause).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(film.pause).toHaveBeenCalledTimes(1);
  });

  it('is taken back when the reader stays', () => {
    const { film, root, begins, ends } = flight();
    ends();
    expect(film.flyAt).not.toHaveBeenCalled();
    followedPlate.set(12);
    begins();
    ends();
    expect(film.flyAt).toHaveBeenLastCalledWith(null);
    expect(root.hasAttribute('data-flying')).toBe(false);
    vi.advanceTimersByTime(FLIGHT_MS);
    expect(film.pause).not.toHaveBeenCalled();
  });
});
