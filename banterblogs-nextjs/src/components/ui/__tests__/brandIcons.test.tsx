import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ArrowRight } from 'lucide-react';
import { Facebook, Github, Linkedin, Twitter } from '../brandIcons';

// lucide-react 1.0 dropped its brand icons; the site keeps the four it used,
// drawn as lucide draws every other icon, so they sit in a row with them.

const svg = (markup: string) => new DOMParser().parseFromString(markup, 'text/html').querySelector('svg')!;
const FRAME_ATTRIBUTES = ['viewBox', 'width', 'height', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'];

describe('brand icons', () => {
  const reference = svg(renderToStaticMarkup(<ArrowRight />));

  it.each([
    ['Github', Github],
    ['Linkedin', Linkedin],
    ['Twitter', Twitter],
    ['Facebook', Facebook],
  ])('%s is drawn on the frame every lucide icon uses', (_name, Icon) => {
    const icon = svg(renderToStaticMarkup(<Icon className="h-5 w-5" />));
    for (const attribute of FRAME_ATTRIBUTES) expect(icon.getAttribute(attribute), attribute).toBe(reference.getAttribute(attribute));
    expect(icon.getAttribute('class')).toContain('h-5 w-5');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.children.length).toBeGreaterThan(0);
  });
});
