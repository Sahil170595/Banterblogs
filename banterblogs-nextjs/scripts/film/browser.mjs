// Opens the film in a browser with a real GPU and reads its pictures back.
import { createServer } from 'node:http';
import { chromium } from '@playwright/test';

/** Everything has to be in: the machines are modelled and every shader is compiled, which on a slow GPU takes most of a minute. */
const LOAD_TIMEOUT_MS = 120_000;
const RGBA = 4;

const GPU_ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];

/**
 * Headless Chromium on Direct3D. A laptop with two GPUs hands out the integrated one unless `discrete` asks for the other.
 * @param {{ discrete?: boolean }} options
 */
export const launchBrowser = ({ discrete = false } = {}) =>
  chromium.launch({ channel: 'chromium', args: [...GPU_ARGS, ...(discrete ? ['--force_high_performance_gpu'] : [])] });

/** A GPU letters the archive's plates a little differently each time, so for a picture that can be made again the CPU does it. */
export const drawLetteringOnCpu = (page) =>
  page.addInitScript(() => {
    const { getContext } = OffscreenCanvas.prototype;
    OffscreenCanvas.prototype.getContext = function (kind, options) {
      return getContext.call(this, kind, kind === '2d' ? { ...options, willReadFrequently: true } : options);
    };
  });

/**
 * A page with the whole film loaded and frozen.
 * @param {import('@playwright/test').Browser} browser
 * @param {{ url: string, width: number, height: number, dpr?: number, tier?: 'high' | 'low', time?: number }} options
 */
export async function openFilm(browser, { url, width, height, dpr = 1, tier, time = 0 }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
  await drawLetteringOnCpu(page);
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`[film page] ${message.text()}`);
  });
  const query = new URLSearchParams({ still: '1', t: String(time), dpr: String(dpr), ...(tier && { tier }) });
  await page.goto(`${url}?${query}`);
  await page.waitForFunction(() => window.filmReady !== undefined, undefined, { timeout: LOAD_TIMEOUT_MS });
  await page.evaluate(() => window.filmReady);
  return page;
}

/** Where the page posts its pictures: the debugging protocol takes three times as long over a large one. */
let mailbox;
function openMailbox() {
  mailbox ??= new Promise((resolve, reject) => {
    const awaited = new Map();
    const server = createServer((request, response) => {
      const parts = [];
      request.on('data', (part) => parts.push(part));
      request.on('end', () => {
        response.writeHead(204).end();
        awaited.get(request.url)?.(Buffer.concat(parts));
        awaited.delete(request.url);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ address: `http://127.0.0.1:${server.address().port}`, awaited, sent: 0 }));
    // a script that is done may end with it open
    server.unref();
  });
  return mailbox;
}

/**
 * One picture, straight from the canvas: rows from the top, four bytes to a pixel. skyTime and round as in FilmDebug.probe.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<{ width: number, height: number, data: Buffer }>}
 */
export async function readFrame(page, u, time = 0, skyTime = time, round = undefined) {
  const box = await openMailbox();
  const slot = `/${box.sent++}`;
  const posted = new Promise((resolve) => box.awaited.set(slot, resolve));
  const { width, height } = await page.evaluate(
    async ([u, time, skyTime, round, channels, address]) => {
      const { film } = window;
      const canvas = document.querySelector('#film');
      film.pause();
      // drawn and read in one task: the canvas is cleared once the browser has shown it
      film.debug.probe(u, time, 0, skyTime, round);
      const gl = canvas.getContext('webgl2');
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
      const pixels = new Uint8Array(width * height * channels);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      // as a blob: the bare array takes ten times as long to send
      await fetch(address, { method: 'POST', mode: 'no-cors', body: new Blob([pixels]) });
      return { width, height };
    },
    [u, time, skyTime, round, RGBA, box.address + slot],
  );
  const bottomUp = await posted;
  const row = width * RGBA;
  if (bottomUp.length !== row * height) throw new Error(`the picture at ${u} came with ${bottomUp.length} bytes, not ${row * height}`);
  const data = Buffer.alloc(bottomUp.length);
  for (let y = 0; y < height; y++) bottomUp.copy(data, y * row, (height - 1 - y) * row, (height - y) * row);
  return { width, height, data };
}
