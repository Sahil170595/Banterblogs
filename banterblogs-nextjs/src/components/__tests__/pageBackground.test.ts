import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The interior page background (.chimera-shell on <main>, globals.css). Phase
// R3 (A3): the 48px wallpaper grid is gone, and the three ember and accent
// glows became one quiet horizon behind the header; the starfield specks,
// the landing's continuity, stay. The 2026-11 design pass lit the page from
// that horizon: a hot inner band over the ember falloff, and film grain, all
// still on the one ::after layer.

const CSS = fs.readFileSync(path.join(process.cwd(), 'src', 'app', 'globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (selector: string) => {
  const at = CSS.indexOf(`${selector} {`);
  return at < 0 ? null : CSS.slice(at, CSS.indexOf('}', at));
};

describe('interior page background', () => {
  it('draws no wallpaper grid', () => {
    expect(rule('.chimera-shell::before')).toBeNull();
    expect(CSS).not.toMatch(/background-size:\s*48px 48px/);
  });

  it('keeps the three starfield speck layers, one grain tile and the ember horizon as a hot band over its falloff, and nothing else', () => {
    const layer = rule('.chimera-shell::after') ?? '';
    const gradients = layer.match(/radial-gradient\(/g) ?? [];
    expect(gradients).toHaveLength(5);
    expect(layer.match(/radial-gradient\(circle 1(?:\.5)?px at/g)).toHaveLength(3);
    const glows = [...layer.matchAll(/radial-gradient\(ellipse[^,]+,\s*hsl\(var\(--([\w-]+)\)/g)].map((match) => match[1]);
    expect(glows).toEqual(['ember-hot', 'primary']);
    expect(layer.match(/url\("data:image\/svg\+xml/g)).toHaveLength(1);
    expect(layer).toMatch(/feTurbulence/);
    expect(layer).not.toMatch(/--accent/);
  });

  it('gives each layer its own alpha instead of dimming the whole layer, so the horizon can be brighter than the specks', () => {
    const layer = rule('.chimera-shell::after') ?? '';
    expect(layer).not.toMatch(/(^|[\s;])opacity:/);
    expect(layer).toMatch(/mix-blend-mode:\s*screen/);
  });

  it('reaches up under the header, so the horizon sits behind the bar with no seam where the page begins', () => {
    const layer = rule('.chimera-shell::after') ?? '';
    expect(layer).toMatch(/inset:\s*calc\(-1 \* var\(--site-header-height\)\) 0 0;/);
  });

  it('sizes the horizon in fixed units, so a long page does not stretch it down the page', () => {
    const glows = [...(rule('.chimera-shell::after') ?? '').matchAll(/radial-gradient\(ellipse ([^,]+) at ([^,]+),/g)];
    expect(glows).toHaveLength(2);
    for (const glow of glows) {
      expect(glow[1]).not.toMatch(/%/);
      expect(glow[2]).toMatch(/^50% -/);
    }
  });
});
