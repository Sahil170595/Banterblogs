import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { CARD, CARD_ALT, CARD_FILES, CARD_RECORD, CARD_SIZE } from '../../../scripts/render-share-card.mjs';
import { MEASUREMENTS, REPORTS } from '../constants';

// The card a shared link shows is a picture, so no import keeps its figures
// current: it said 1.34M+ long after the pages said more. The script that
// draws it records what it drew; when a figure changes, this fails until the
// card is drawn again (node scripts/render-share-card.mjs).

const at = (file: string) => path.join(process.cwd(), file);
const record = JSON.parse(fs.readFileSync(at(CARD_RECORD), 'utf8')) as { card: unknown; sha256: string };

describe('the share card', () => {
  it('states the current counts, and none that has no source', () => {
    expect(CARD.facts).toEqual([`${REPORTS.DISPLAY} technical reports`, `${MEASUREMENTS.DISPLAY} measurements`]);
    expect(record.card).toEqual(CARD);
  });

  it.each(CARD_FILES)('is what was drawn: %s.png', async (file) => {
    const png = fs.readFileSync(at(`${file}.png`));
    expect(createHash('sha256').update(png).digest('hex')).toBe(record.sha256);
    const { width, height, format } = await sharp(png).metadata();
    expect({ width, height, format }).toEqual({ ...CARD_SIZE, format: 'png' });
  });

  it.each(CARD_FILES)('reads the same aloud: %s.alt.txt', (file) => {
    expect(fs.readFileSync(at(`${file}.alt.txt`), 'utf8')).toBe(CARD_ALT);
    for (const fact of CARD.facts) expect(CARD_ALT).toContain(fact);
  });
});
