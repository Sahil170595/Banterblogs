import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import tailwindConfig from '../../tailwind.config';

// Phase R7 (landing type): the landing's heading was the one thing set in
// Space Grotesk, a third face fetched late by the landing alone, which
// swapped under its LCP heading on a slow link. The heading now takes the
// site's title face (text-display-32). The 2026-11 design pass gave that
// title role a face of its own again, this time declared and preloaded by
// the root layout and reached only through the title roles, so the site
// loads three faces: Manrope for words, JetBrains Mono for labels and
// Newsreader for page titles.

const SRC = path.join(process.cwd(), 'src');
const read = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full);
    return /\.tsx$/.test(entry.name) ? [full] : [];
  });
}

describe('site faces', () => {
  const layout = read('app/layout.tsx');

  it('are Manrope, JetBrains Mono and Newsreader, all declared by the root layout and preloaded', () => {
    const imported = /import \{([^}]*)\} from ["']next\/font\/google["']/.exec(layout)?.[1] ?? '';
    expect(imported.split(',').map((name) => name.trim()).filter(Boolean).sort()).toEqual(['JetBrains_Mono', 'Manrope', 'Newsreader']);
    for (const face of ['Manrope', 'JetBrains_Mono', 'Newsreader']) {
      const call = new RegExp(`${face}\\(\\{([^}]*)\\}\\)`).exec(layout)?.[1] ?? '';
      expect(call, face).not.toBe('');
      expect(call, face).not.toMatch(/preload:\s*false/);
    }
  });

  it('reach the title face only through the title roles: no family token, no utility, no page naming it', () => {
    expect(layout).not.toMatch(/Space_Grotesk/);
    expect(Object.keys(tailwindConfig.theme?.extend?.fontFamily ?? {})).not.toContain('display');
    const css = read('app/globals.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/--font-display|(^|[\s,}])\.display\s*[{,]/m);
    // the three title roles in tailwind.config.ts, and the report title that mirrors them
    const config = fs.readFileSync(path.join(process.cwd(), 'tailwind.config.ts'), 'utf8');
    expect(config.match(/var\(--font-display\)/g)).toHaveLength(1);
    expect(config.match(/"\.text-(?:heading-48|display-72|display-32)": TITLE_ROLE/g)).toHaveLength(3);
    const reading = read('app/reading.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(reading.match(/--font-display/g)).toHaveLength(1);
    expect(/\.report-title \{[^}]*--font-display/.test(reading)).toBe(true);
    expect(sourceFiles(SRC).filter((file) => /--font-display/.test(fs.readFileSync(file, 'utf8'))).map((file) => path.relative(SRC, file).split(path.sep).join('/'))).toEqual(['app/layout.tsx']);

    // the class, not the display-72/display-32 type roles
    const users = sourceFiles(SRC)
      .filter((file) => /className=\{?["'`][^"'`]*\b(display|font-display)\b(?!-)/.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.relative(SRC, file).split(path.sep).join('/'));
    expect(users).toEqual([]);
    // the scan can see: the /show title and the landing heading use the roles
    expect(sourceFiles(SRC).map((file) => path.relative(SRC, file).split(path.sep).join('/'))).toEqual(
      expect.arrayContaining(['app/show/page.tsx', 'components/galactic/GalacticHero.tsx']),
    );
  });
});
