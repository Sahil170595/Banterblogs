import { act, cleanup, render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { NAV_RECEDE_ATTRIBUTE, NAV_START_EVENT } from '@/components/motion/navRecede';
import { ActRail } from '../ActRail';
import { ACT_NAMES } from '../actCopy';
import { ACTS } from '../acts';
import { currentAct } from '../filmPath';

// The slim rail: one labelled nav, twelve real anchors, the current act
// marked for everyone, and no counters. Ported from the old system rail.

const items = ACTS.map(({ id }) => ({ id, name: ACT_NAMES[id] }));

afterEach(() => {
  cleanup();
  currentAct.set(0);
});

describe('the act rail', () => {
  it('is one labelled nav of twelve real anchors, in film order, in the served HTML', () => {
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(<ActRail items={items} />);
    const nav = host.querySelector('nav')!;
    expect(host.querySelectorAll('nav')).toHaveLength(1);
    expect(nav.getAttribute('aria-label')).toBe('Acts');
    const links = [...nav.querySelectorAll('a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual(ACTS.map(({ id }) => `#${id}`));
    expect(links.map((link) => link.textContent)).toEqual(items.map(({ name }) => name));
    expect(links[0].getAttribute('aria-current')).toBe('true');
  });

  it('marks the act on screen, one at a time, as it changes', () => {
    render(<ActRail items={items} />);
    const current = () => screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'true').map((link) => link.textContent);
    expect(current()).toEqual(['Opening']);
    act(() => currentAct.set(4));
    expect(current()).toEqual(['JARVIS Console']);
  });

  it('does not announce the scroll: no live region, no counters', () => {
    const html = renderToStaticMarkup(<ActRail items={items} />);
    expect(html).not.toMatch(/aria-live|role="status"/);
    const text = within(render(<ActRail items={items} />).container).getByRole('navigation').textContent ?? '';
    expect(text).not.toMatch(/\d/);
  });

  it('gives every act a target at least 24px tall (WCAG 2.5.8)', () => {
    render(<ActRail items={items} />);
    for (const link of screen.getAllByRole('link')) expect(link.className).toMatch(/\bh-6\b/);
  });

  it('recedes with the copy when a navigation leaves', () => {
    render(<ActRail items={items} />);
    act(() => void window.dispatchEvent(new Event(NAV_START_EVENT)));
    expect(screen.getByRole('navigation').hasAttribute(NAV_RECEDE_ATTRIBUTE)).toBe(true);
  });
});
