// Draws the card a shared link shows (src/app/opengraph-image.png and its
// twin twitter-image.png) in the site's own type and colours, with the counts
// from src/lib/constants.ts, and writes its alt text. What it drew is
// recorded in src/lib/shareCard.json, so a count that moves on fails a test
// (shareCard.test.ts) until the card is drawn again.
//
// Imports TypeScript, so it needs Node 22.18 or later.
//
// usage (from banterblogs-nextjs/, with a production build running):
//   npx next build && npx next start -H 127.0.0.1 -p 3305
//   node scripts/render-share-card.mjs [--base http://127.0.0.1:3305]
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { MEASUREMENTS, REPORTS, SITE_CONFIG } from '../src/lib/constants.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CARD_FILES = ['src/app/opengraph-image', 'src/app/twitter-image'];
export const CARD_RECORD = 'src/lib/shareCard.json';
/** what the networks crop to */
export const CARD_SIZE = { width: 1200, height: 630 };
export const CARD = {
  field: ['Constitutional AI', 'LLM serving-safety research'],
  name: SITE_CONFIG.NAME,
  facts: [`${REPORTS.DISPLAY} technical reports`, `${MEASUREMENTS.DISPLAY} measurements`],
  site: 'chimeraforge.vercel.app',
};
export const CARD_ALT = `${CARD.name}: constitutional AI and LLM serving-safety research. ${CARD.facts.join(', ')}.`;

const NAVIGATION_TIMEOUT_MS = 30_000;

function parseArgs(argv) {
  const args = { base: 'http://127.0.0.1:3305' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') args.base = argv[++i];
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  return args;
}

// runs in the page, which brings the fonts and the colours; resolves once the card's type is loaded
async function drawCard(card) {
  const line = (text, style, className = '') => {
    const el = document.createElement('div');
    el.textContent = text;
    el.className = className;
    el.style.cssText = style;
    return el;
  };
  const sheet = document.createElement('div');
  sheet.style.cssText = `position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;justify-content:center;padding:0 88px;
    font-family:var(--font-sans);letter-spacing:-0.01em;
    background:radial-gradient(circle at 104% 108%, hsl(var(--primary) / 0.3), hsl(var(--primary) / 0.1) 32%, transparent 56%), hsl(var(--background))`;
  sheet.append(
    line(card.field.join('  ·  '), 'white-space:pre;font-size:30px;font-weight:500;color:hsl(var(--primary))'),
    line(card.name, 'margin-top:36px;font-size:148px;line-height:1.05;color:hsl(var(--foreground))', 'text-display-96'),
    line('', 'margin-top:36px;width:120px;height:6px;background:hsl(var(--primary))'),
    line(card.facts.join('  ·  '), 'white-space:pre;margin-top:40px;font-size:36px;color:hsl(var(--foreground) / 0.85)'),
    line(card.site, 'margin-top:44px;font-size:28px;color:hsl(var(--foreground) / 0.65)'),
  );
  document.body.append(sheet);
  await document.fonts.ready;
  return { width: sheet.scrollWidth, height: sheet.scrollHeight };
}

async function main() {
  const { base } = parseArgs(process.argv.slice(2));
  // only the script needs a browser; the test imports the constants above
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: CARD_SIZE, colorScheme: 'dark', reducedMotion: 'reduce' });
    const response = await page.goto(base, { waitUntil: 'networkidle', timeout: NAVIGATION_TIMEOUT_MS });
    if (!response?.ok()) throw new Error(`${base} answered ${response?.status()}`);
    const drawn = await page.evaluate(drawCard, CARD);
    if (drawn.width > CARD_SIZE.width || drawn.height > CARD_SIZE.height) throw new Error(`the card's text does not fit: ${drawn.width}x${drawn.height}`);
    const png = await sharp(await page.screenshot({ type: 'png' })).png({ compressionLevel: 9, effort: 10 }).toBuffer();
    for (const file of CARD_FILES) {
      writeFileSync(path.join(ROOT, `${file}.png`), png);
      writeFileSync(path.join(ROOT, `${file}.alt.txt`), CARD_ALT);
    }
    const record = { card: CARD, sha256: createHash('sha256').update(png).digest('hex') };
    writeFileSync(path.join(ROOT, CARD_RECORD), `${JSON.stringify(record, null, 2)}\n`);
    console.log(`share card: ${CARD_ALT} ${png.length} bytes`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
