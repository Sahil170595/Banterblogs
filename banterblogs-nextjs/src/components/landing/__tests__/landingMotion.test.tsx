import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NAV_RECEDE_ATTRIBUTE, NAV_RECEDE_RESET_MS, NAV_START_EVENT } from '@/components/motion/navRecede';
import { LANDING_STYLESHEET } from '../landingStylesheet';
import { MotionControl } from '../MotionControl';
import { MOTION_STORAGE_KEY, addMover, landingMotion, setMotionPaused } from '../landingMotion';

// "Pause motion" (WCAG 2.2.2): the film's ambient time and the clips run on
// their own, so the page has a stop control wherever one of them runs, and
// the choice is remembered. Ported from the old hero's motion tests.

let remove: (() => void) | undefined;
const addOne = () => act(() => void (remove = addMover()));

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  act(() => {
    remove?.();
    setMotionPaused(false);
  });
  remove = undefined;
  vi.restoreAllMocks();
});

describe('the stop control', () => {
  it('is absent while nothing on the page moves by itself, and from the served HTML', () => {
    expect(renderToStaticMarkup(<MotionControl />)).toBe('');
    render(<MotionControl />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('comes with the first thing that moves and leaves with the last', () => {
    render(<MotionControl />);
    addOne();
    expect(screen.getByRole('button', { name: 'Pause motion' })).toBeTruthy();
    act(() => remove?.());
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('pauses, says so, and remembers it across visits', () => {
    render(<MotionControl />);
    addOne();
    fireEvent.click(screen.getByRole('button', { name: 'Pause motion' }));
    expect(landingMotion.paused).toBe(true);
    expect(window.localStorage.getItem(MOTION_STORAGE_KEY)).toBe('paused');
    const button = screen.getByRole('button', { name: 'Resume motion' });
    expect(button.dataset.motion).toBe('paused');
    fireEvent.click(button);
    expect(landingMotion.paused).toBe(false);
    expect(window.localStorage.getItem(MOTION_STORAGE_KEY)).toBeNull();
  });

  it('keeps the key visitors already have a choice stored under', () => {
    expect(MOTION_STORAGE_KEY).toBe('chimeraforge:landing-motion');
  });

  it('opens paused for a visitor who paused it before', () => {
    window.localStorage.setItem(MOTION_STORAGE_KEY, 'paused');
    render(<MotionControl />);
    addOne();
    expect(screen.getByRole('button', { name: 'Resume motion' })).toBeTruthy();
    expect(landingMotion.paused).toBe(true);
  });

  it('still works, and says so in the console, where storage is refused', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    render(<MotionControl />);
    addOne();
    fireEvent.click(screen.getByRole('button', { name: 'Pause motion' }));
    expect(landingMotion.paused).toBe(true);
    expect(warn).toHaveBeenCalledWith('[landing] stored motion preference unavailable', expect.any(Error));
    expect(warn).toHaveBeenCalledWith('[landing] could not persist motion preference', expect.any(Error));
  });

  it('recedes with the copy when a navigation leaves, and comes back if the page stays', () => {
    vi.useFakeTimers();
    render(<MotionControl />);
    addOne();
    const button = screen.getByRole('button');
    act(() => void window.dispatchEvent(new Event(NAV_START_EVENT)));
    expect(button.hasAttribute(NAV_RECEDE_ATTRIBUTE)).toBe(true);
    act(() => vi.advanceTimersByTime(NAV_RECEDE_RESET_MS));
    expect(button.hasAttribute(NAV_RECEDE_ATTRIBUTE)).toBe(false);
    vi.useRealTimers();
  });

  it('is a target a finger can hit, clear of the home indicator', () => {
    render(<MotionControl />);
    addOne();
    // placed by the landing's sheet, which keeps the archive's rows clear of it
    expect(screen.getByRole('button').classList.contains('motion-control')).toBe(true);
    const rule = /\.motion-control \{([^}]*)\}/.exec(LANDING_STYLESHEET)?.[1] ?? '';
    // 44px at the default type size
    expect(rule).toMatch(/\bwidth:\s*2\.75rem/);
    expect(rule).toMatch(/\bheight:\s*2\.75rem/);
    expect(rule).toMatch(/env\(safe-area-inset-bottom\)/);
  });
});
