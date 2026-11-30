import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { jsonLdMarkup } from '../jsonLd';

// JSON-LD goes into an inline <script>. JSON.stringify leaves "<" alone, so a
// title holding "</script>" closed the block and ran what followed; a report
// with no catalog entry takes its title from the markdown's own heading.

const SRC = path.resolve(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe('JSON-LD markup', () => {
  const hostile = { '@type': 'TechArticle', headline: '</script><script>alert(1)</script>', about: '<!-- <b>' };

  it('cannot close the script element it sits in', () => {
    const markup = jsonLdMarkup(hostile);
    expect(markup).not.toContain('<');
    expect(markup.toLowerCase()).not.toContain('</script');
  });

  it('still parses to the same data', () => {
    expect(JSON.parse(jsonLdMarkup(hostile))).toEqual(hostile);
  });

  it('is the only way a page writes JSON into a script', () => {
    const raw = sourceFiles(SRC).filter((file) => /__html:\s*JSON\.stringify/.test(fs.readFileSync(file, 'utf8')));
    expect(raw.map((file) => path.relative(SRC, file))).toEqual([]);
  });
});
