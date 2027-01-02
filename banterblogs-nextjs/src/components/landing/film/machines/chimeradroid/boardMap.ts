import * as THREE from 'three';
import { TAU, rng, type Rng } from '../../kit';
import type { Area } from './common';

// The circuit board's copper as one relief map: routed tracks, vias and gold
// pads. It is drawn on a canvas, height in red and tone in green, and turned
// into normals. A tone over 0.88 is gold: see `ceramic` in the board's surface.

const { floor, max, round, sqrt } = Math;

/** Heights, 0 to 255. */
const BASE = 100;
const POUR = BASE + 8;
const TRACK = 150;
const GOLD = 175;
const HOLE = 60;
/** Tones, 0 to 255. */
const TONE = { mask: 118, track: 178, via: 238, gold: 240, clear: 108, hole: 40 };
const PITCH = 0.0165;
/** How much sooner the inner tracks of a run turn, for each unit they lie inside: tan(22.5 degrees). */
const TURN_LEAD = 0.4142;
/** Height differences to slopes. */
const SLOPE = (0.34 * 6) / 255;

const ink = (height: number, tone: number) => `rgb(${height},${tone},0)`;

/** A 2D canvas in the board's own units, its origin in the middle and y up. */
interface Pen {
  canvas: OffscreenCanvasRenderingContext2D;
  /** pixels to a unit */
  scale: number;
  x(at: number): number;
  y(at: number): number;
}

/** size: width and height in units. keepOut: parts that need a fence round them and a clear floor. */
export function boardMap(size: readonly [number, number], keepOut: readonly Area[], pixels: number): THREE.DataTexture {
  const width = pixels;
  const height = round((pixels * size[1]) / size[0]);
  const canvas = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (!canvas) throw new Error('chimeradroid: no 2D canvas for the circuit board');
  const scale = width / size[0];
  const pen: Pen = {
    canvas,
    scale,
    x: (at) => (at + size[0] / 2) * scale,
    y: (at) => (size[1] / 2 - at) * scale,
  };
  canvas.fillStyle = ink(BASE, TONE.mask);
  canvas.fillRect(0, 0, width, height);
  canvas.lineJoin = 'round';
  // every draw from `random` is part of the look: their order must not change
  const random = rng(31);
  drawPours(pen, random);
  drawTracks(pen, random);
  drawVias(pen, random);
  for (const area of keepOut) drawFence(pen, area);
  return reliefTexture(canvas.getImageData(0, 0, width, height).data, width, height, size);
}

/** Copper poured under the mask. */
function drawPours({ canvas, scale, x, y }: Pen, random: Rng): void {
  for (let i = 0; i < 26; i++) {
    canvas.fillStyle = ink(POUR, 104 + random() * 34);
    canvas.fillRect(
      x(random.range(-0.9, 0.6)),
      y(random.range(-1.7, 1.7)),
      random.range(0.12, 0.5) * scale,
      random.range(0.1, 0.4) * scale,
    );
  }
}

/** Parallel tracks: straight, a jog of 45 degrees to one side, straight on. */
interface TrackRun {
  x: number;
  y: number;
  count: number;
  upright: boolean;
  way: number;
  side: number;
  before: number;
  jog: number;
  after: number;
}

function drawTracks(pen: Pen, random: Rng): void {
  pen.canvas.lineWidth = max(1.2, 0.0062 * pen.scale);
  pen.canvas.strokeStyle = ink(TRACK, TONE.track);
  for (let i = 0; i < 40; i++) {
    drawRun(pen, {
      x: random.range(-0.8, 0.7),
      y: random.range(-1.6, 1.6),
      count: 3 + floor(random() * 8),
      upright: random() < 0.55,
      way: random() < 0.5 ? 1 : -1,
      side: random() < 0.5 ? 1 : -1,
      before: random.range(0.15, 0.36),
      jog: random.range(0.06, 0.26),
      after: random.range(0.12, 0.5),
    });
  }
}

function drawRun(
  { canvas, x: toX, y: toY }: Pen,
  { x, y, count, upright, way, side, before, jog, after }: TrackRun,
): void {
  for (let i = 0; i < count; i++) {
    const offset = i * PITCH;
    // the jog starts earlier on the inside, so the spacing holds
    const turn = way * (before - side * offset * TURN_LEAD);
    const corners = [
      [0, 0],
      [turn, 0],
      [turn + way * jog, side * jog],
      [turn + way * (jog + after), side * jog],
    ];
    canvas.beginPath();
    for (const [along, across] of corners) {
      canvas.lineTo(toX(upright ? x + offset + across : x + along), toY(upright ? y + along : y + offset + across));
    }
    canvas.stroke();
  }
}

function drawVias({ canvas, scale, x, y }: Pen, random: Rng): void {
  const RADIUS = 0.0105;
  const dot = (atX: number, atY: number, radius: number, style: string) => {
    canvas.fillStyle = style;
    canvas.beginPath();
    canvas.arc(x(atX), y(atY), radius, 0, TAU);
    canvas.fill();
  };
  for (let i = 0; i < 230; i++) {
    const atX = random.range(-0.78, 0.78);
    const atY = random.range(-1.66, 1.66);
    dot(atX, atY, RADIUS * scale, ink(TRACK, TONE.via));
    dot(atX, atY, RADIUS * 0.45 * scale, ink(HOLE, TONE.hole));
  }
}

/** A gold track round a shielded part, then a clear floor with rows of pads for the part itself. */
function drawFence({ canvas, scale, x: toX, y: toY }: Pen, { x, y, w, h }: Area): void {
  const PAD_PITCH = 0.026;
  const left = toX(x - w / 2);
  const top = toY(y + h / 2);
  canvas.strokeStyle = ink(GOLD, TONE.gold);
  canvas.lineWidth = 0.02 * scale;
  canvas.strokeRect(left, top, w * scale, h * scale);
  canvas.fillStyle = ink(BASE, TONE.clear);
  canvas.fillRect(left + 0.012 * scale, top + 0.012 * scale, (w - 0.024) * scale, (h - 0.024) * scale);
  for (const end of [-1, 1]) {
    for (let i = 0.03; i < w - 0.03; i += PAD_PITCH) {
      canvas.fillStyle = ink(GOLD, TONE.gold);
      canvas.fillRect(toX(x - w / 2 + i), toY(y + end * (h / 2 - 0.05)) - 0.014 * scale, 0.012 * scale, 0.028 * scale);
    }
  }
}

/** The drawing as a surface map: normal, cavity (level), tone. */
function reliefTexture(
  drawn: Uint8ClampedArray,
  width: number,
  height: number,
  size: readonly [number, number],
): THREE.DataTexture {
  const relief = new Uint8Array(width * height * 4);
  const stride = width * 4;
  for (let y = 0; y < height; y++) {
    const above = y > 0 ? -stride : 0;
    const below = y < height - 1 ? stride : 0;
    for (let x = 0; x < width; x++) {
      const from = y * stride + x * 4;
      // a canvas counts rows from the top, a texture from the bottom
      const to = (height - 1 - y) * stride + x * 4;
      const dx = (drawn[x < width - 1 ? from + 4 : from] - drawn[x > 0 ? from - 4 : from]) * SLOPE;
      const dy = (drawn[from + above] - drawn[from + below]) * SLOPE;
      const length = 127 / sqrt(dx * dx + dy * dy + 1);
      relief[to] = 127.5 - dx * length;
      relief[to + 1] = 127.5 - dy * length;
      relief[to + 2] = 128;
      relief[to + 3] = drawn[from + 1];
    }
  }
  const texture = new THREE.DataTexture(relief, width, height);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  texture.userData = { size };
  return texture;
}
