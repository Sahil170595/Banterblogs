import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LANDING_CSS } from '../landingStylesheet';
import { PAINT_AHEAD_STYLES, PaintAhead } from '../PaintAhead';

// The first gradient of its kind holds up the film while Chrome builds a shader
// for it, so each kind the landing uses is painted once while the film loads.

/** Every gradient of a sheet, as its kind: linear or radial, and with up to four stops, up to eight, or more. */
function kindsOf(css: string): Set<string> {
  const kinds = new Set<string>();
  for (const { 0: name, index } of css.matchAll(/[a-z-]*gradient\(/g)) {
    let depth = 0;
    let commas = 0;
    for (let i = index + name.length; css[i] !== ')' || depth > 0; i++) {
      if (css[i] === '(') depth++;
      else if (css[i] === ')') depth--;
      else if (css[i] === ',' && depth === 0) commas++;
    }
    const body = css.slice(index + name.length);
    // a direction or a shape before the first stop, which every sheet here writes in lower case words
    const leads = /^(to |closest-side|\d+% \d+% at)/.test(body) ? 1 : 0;
    const stops = commas + 1 - leads;
    kinds.add(`${name.slice(0, -1)} ${stops <= 4 ? 4 : stops <= 8 ? 8 : 'more'}`);
  }
  return kinds;
}

/** What the sheet gives each box, as the browser adds it up: of the rules that match it, the later one counts. */
function stylesOf(boxes: Element[]): Map<string, string>[] {
  const rules = [...PAINT_AHEAD_STYLES.matchAll(/^\s*(\.paint-ahead i[^{]*?)\s*\{([^}]*)\}/gm)];
  return boxes.map((box) => {
    const matching = rules.filter(([, selector]) => box.matches(selector));
    const declarations = matching.flatMap(([, , body]) => body.split(';').filter((line) => line.trim()));
    return new Map(declarations.map((line) => [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()]));
  });
}

describe('the boxes painted ahead', () => {
  it('cover every kind of gradient the landing uses', () => {
    const ahead = kindsOf(PAINT_AHEAD_STYLES);
    expect([...ahead].sort()).toEqual(['linear-gradient 4', 'linear-gradient 8', 'radial-gradient 4']);
    for (const kind of kindsOf(LANDING_CSS)) expect(ahead).toContain(kind);
  });

  it('are there only while the film loads, too faint to see', () => {
    expect(LANDING_CSS).toMatch(/\.paint-ahead\{display: none;?\}/);
    const shown = [...LANDING_CSS.matchAll(/([^{}]+\.paint-ahead)\{([^}]*)\}/g)].filter(([, , body]) => body.includes('display: flex'));
    expect(shown).toHaveLength(1);
    const [[, selector, body]] = shown;
    expect(selector).toBe('.landing[data-film="loading"] .paint-ahead');
    expect(body).toContain('opacity: var(--scene-loading-opacity)');
    expect(body).toContain('pointer-events: none');
  });

  it('are one for every kind, on whole pixels and between them, solid and see-through', () => {
    const { container } = render(<PaintAhead />);
    const root = container.firstElementChild;
    expect(root?.getAttribute('aria-hidden')).toBe('true');
    const styles = stylesOf([...(root?.children ?? [])]);
    const differing = (...names: string[]) => new Set(styles.map((style) => names.map((name) => style.get(name)).join(' | '))).size;
    expect([differing('background'), differing('transform'), differing('opacity')]).toEqual([3, 2, 2]);
    expect(differing('background', 'transform', 'opacity')).toBe(3 * 2 * 2);
    expect(styles).toHaveLength(3 * 2 * 2);
  });
});
