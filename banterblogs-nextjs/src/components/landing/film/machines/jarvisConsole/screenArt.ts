import * as THREE from 'three';
import { TAU, rng, type Rng, type Vec2 } from '../../kit';
import { ACTS } from '../../../acts';

// What the four screens of the bridge show: a chat that is being written, the
// control room, the ranking of the agents, and work in lanes. Shapes only, no
// words and no figures, because there is no live data behind them.
//
// The picture is data, not colour. Red is ink, green goes from pale to hot, and
// blue is when: a phase that the shader turns into movement (screens.ts).

const { cos, floor, max, min, sin } = Math;

/** Pixels of one screen. */
const WIDTH = 1024;
const HEIGHT = 768;
/** The control room shows every system, on a ring round the gateway. */
export const SYSTEMS_SHOWN = ACTS.filter(({ system }) => system).length;
/** Pixels of the box that stands for one system. */
export const SYSTEM_BOX = { width: 116, height: 68, radius: 14 };

/** A colour that is data: how much ink, how hot, and when it moves (0 is never). */
const tone = (ink: number, hot = 0, phase = 0) => `rgb(${(ink * 255) | 0},${(hot * 255) | 0},${(phase * 255) | 0})`;
/** Phases stay clear of 0, which stands still, and of 1. */
const PHASE = { first: 0.06, range: 0.9 };

type Pen = OffscreenCanvasRenderingContext2D;

interface Writing {
  ink: number;
  hot?: number;
  /** the phase of each word, by how far along the line it is */
  when?: (along: number) => number;
}

/** One screen as it is drawn. The order of the strokes is also the order of the random draws. */
class Sheet {
  constructor(
    readonly pen: Pen,
    readonly random: Rng,
  ) {}

  bar(x: number, y: number, width: number, height: number, style: string, radius = min(6, height / 2)): void {
    this.pen.fillStyle = style;
    this.pen.beginPath();
    this.pen.roundRect(x, y, max(width, 1), height, radius);
    this.pen.fill();
  }

  dot(x: number, y: number, radius: number, style: string): void {
    this.pen.fillStyle = style;
    this.pen.beginPath();
    this.pen.arc(x, y, radius, 0, TAU);
    this.pen.fill();
  }

  circle(x: number, y: number, radius: number, line: number, style: string): void {
    this.pen.lineWidth = line;
    this.pen.strokeStyle = style;
    this.pen.beginPath();
    this.pen.arc(x, y, radius, 0, TAU);
    this.pen.stroke();
  }

  /** A line of writing seen from a distance: word-sized bars. */
  words(x: number, y: number, width: number, height: number, { ink, hot = 0, when = () => 0 }: Writing): void {
    const SHORTEST = 14;
    const SPACE = 11;
    const { pen, random } = this;
    let at = 0;
    while (at < width - SHORTEST) {
      const length = min(width - at, 16 + random() * random() * 88 + random() * 22);
      const phase = when(at / width);
      if (phase) {
        // the phase reaches past the word, or its edges would light up on their own
        pen.fillStyle = tone(0, hot, phase);
        pen.fillRect(x + at - 6, y - 8, length + 12, height + 16);
      }
      this.bar(x + at, y, length, height, tone(ink * (0.82 + 0.18 * random()), hot, phase), height * 0.35);
      at += length + SPACE;
    }
  }

  heading(x: number, y: number, width: number, height: number, ruleY: number): void {
    this.words(x, y, width, height, { ink: 0.85 });
    this.bar(x, ruleY, 70, 4, tone(0.9, 1));
  }
}

/** A list of conversations, a thread, and the reply that is still arriving. */
function drawChat(sheet: Sheet): void {
  const { random } = sheet;
  sheet.bar(0, 0, 250, HEIGHT, tone(0.05));
  for (let i = 0; i < 7; i++) {
    const y = 96 + i * 84;
    const open = i === 1;
    if (open) sheet.bar(14, y - 18, 222, 70, tone(0.16, 0.25), 12);
    sheet.dot(46, y + 17, 14, tone(open ? 0.8 : 0.3, open ? 1 : 0.5));
    sheet.words(74, y + 2, 120 + random() * 30, 9, { ink: open ? 0.9 : 0.42 });
    sheet.words(74, y + 24, 90 + random() * 50, 6, { ink: 0.2 });
  }
  sheet.words(300, 44, 220, 13, { ink: 0.85 });
  sheet.bar(280, 84, WIDTH - 320, 2, tone(0.12), 1);
  drawThread(sheet);
  sheet.bar(290, HEIGHT - 82, WIDTH - 342, 52, tone(0.1), 26);
  sheet.words(318, HEIGHT - 61, 170, 8, { ink: 0.25 });
  sheet.dot(WIDTH - 78, HEIGHT - 56, 17, tone(0.95, 1));
}

function drawThread(sheet: Sheet): void {
  const LINE = 27;
  const { random } = sheet;
  let y = 122;
  const say = (own: boolean, lines: number, width: number, arriving = false) => {
    const height = lines * LINE + 30;
    const x = own ? WIDTH - 52 - width : 290;
    if (own) sheet.bar(x, y, width, height, tone(0.17, 0.75), 18);
    else sheet.dot(x + 12, y + 24, 9, tone(0.85, 1));
    for (let i = 0; i < lines; i++) {
      const length = (width - 66) * (i === lines - 1 ? 0.45 + 0.3 * random() : 0.94);
      sheet.words(x + (own ? 24 : 42), y + 19 + i * LINE, length, 10, {
        ink: own ? 0.8 : 0.72,
        hot: own ? 0.12 : 0,
        when: arriving ? (along) => PHASE.first + (0.92 * (i + along)) / lines : undefined,
      });
    }
    y += height + 22;
  };
  say(true, 1, 380);
  say(false, 3, 610);
  say(true, 2, 430);
  say(false, 7, 640, true);
}

/** The systems round one gateway, with traffic on every link, and a column of states. */
function drawControlRoom(sheet: Sheet): void {
  const { pen } = sheet;
  const CENTRE: Vec2 = [350, 410];
  const [cx, cy] = CENTRE;
  /** the ring is this much wider than it is high */
  const WIDER = 1.08;
  sheet.heading(44, 40, 260, 13, 74);
  const systems = Array.from({ length: SYSTEMS_SHOWN }, (_, i): Vec2 => {
    const angle = (i / SYSTEMS_SHOWN) * TAU - 0.35;
    const radius = i % 2 ? 268 : 232;
    return [cx + radius * cos(angle) * WIDER, cy + radius * sin(angle)];
  });
  pen.lineWidth = 2;
  for (const radius of [116, 250]) {
    pen.strokeStyle = tone(0.1);
    pen.beginPath();
    pen.ellipse(cx, cy, radius * WIDER, radius, 0, 0, TAU);
    pen.stroke();
  }
  systems.forEach((system, i) => drawTraffic(pen, CENTRE, system, i));
  for (const system of systems) drawSystem(sheet, system);
  sheet.dot(cx, cy, 74, tone(0.06));
  pen.lineWidth = 7;
  pen.strokeStyle = tone(1, 1);
  pen.stroke();
  sheet.circle(cx, cy, 56, 2, tone(0.7, 0));
  sheet.dot(cx, cy, 15, tone(1, 0.1));
  drawStates(sheet);
}

/** Dashes from the gateway to a system. They run outward on every other link, and inward on the rest. */
function drawTraffic(pen: Pen, [cx, cy]: Vec2, [x, y]: Vec2, link: number): void {
  const DASHES = 26;
  for (let k = 0; k < DASHES; k++) {
    const from = (k + 0.1) / DASHES;
    const to = (k + 0.8) / DASHES;
    const order = (link % 2 ? k : DASHES - k) / DASHES;
    pen.strokeStyle = tone(0.42, link % 3 ? 0.55 : 1, PHASE.first + PHASE.range * order);
    pen.lineWidth = 5;
    pen.beginPath();
    pen.moveTo(cx + (x - cx) * from, cy + (y - cy) * from);
    pen.lineTo(cx + (x - cx) * to, cy + (y - cy) * to);
    pen.stroke();
  }
}

function drawSystem(sheet: Sheet, [x, y]: Vec2): void {
  const { pen } = sheet;
  const { width, height, radius } = SYSTEM_BOX;
  const [left, top] = [x - width / 2, y - height / 2];
  sheet.bar(left, top, width, height, tone(0.045), radius);
  pen.lineWidth = 3;
  pen.strokeStyle = tone(0.7, 0.3);
  pen.beginPath();
  pen.roundRect(left, top, width, height, radius);
  pen.stroke();
  sheet.words(x - 40, y - 14, 72, 9, { ink: 0.8 });
  sheet.words(x - 40, y + 8, 50, 6, { ink: 0.32, hot: 0.6 });
}

function drawStates(sheet: Sheet): void {
  const SAMPLES = 22;
  const { random } = sheet;
  for (let i = 0; i < 6; i++) {
    const y = 106 + i * 104;
    sheet.bar(714, y, 270, 84, tone(0.075, 0.3), 12);
    sheet.dot(744, y + 26, 9, tone(0.9, i === 2 ? 1 : 0.2));
    sheet.words(768, y + 21, 130, 10, { ink: 0.75 });
    for (let k = 0; k < SAMPLES; k++) {
      const height = 6 + 22 * random() * random();
      const phase = PHASE.first + (PHASE.range * k) / SAMPLES;
      sheet.bar(736 + k * 11, y + 72 - height, 7, height, tone(0.5, 0.6, phase), 2);
    }
  }
}

/** The agents in order, longest bar first, each with the way it last moved. */
function drawRanking(sheet: Sheet): void {
  const FULL = 720;
  const CELL = 18;
  const { random } = sheet;
  sheet.heading(48, 44, 300, 14, 80);
  let score = 0.96;
  for (let i = 0; i < 6; i++) {
    const y = 128 + i * 102;
    const first = i === 0;
    if (first) sheet.bar(30, y - 16, WIDTH - 60, 88, tone(0.11, 0.6), 16);
    sheet.circle(84, y + 28, 24, 5, tone(first ? 1 : 0.6, first ? 1 : 0.35));
    sheet.dot(84, y + 28, 9, tone(first ? 1 : 0.45, 0.2));
    sheet.words(134, y + 4, 170 + random() * 60, 11, { ink: first ? 1 : 0.6 });
    sheet.bar(134, y + 34, FULL, 17, tone(0.09));
    const length = FULL * score;
    for (let k = 0; k * CELL < length; k++) {
      const style = tone(first ? 0.95 : 0.55, first ? 0.85 : 0.5, PHASE.first + (PHASE.range * k) / (FULL / CELL));
      sheet.bar(134 + k * CELL, y + 34, min(15, length - k * CELL), 17, style, 3);
    }
    score -= 0.05 + random() * 0.1;
    drawTrend(sheet.pen, 924, y + 28, i % 3 !== 1);
  }
}

/** A triangle that points up or down. */
function drawTrend(pen: Pen, x: number, y: number, up: boolean): void {
  const base = y + (up ? 11 : -11);
  pen.fillStyle = tone(up ? 0.9 : 0.35, up ? 1 : 0.4);
  pen.beginPath();
  pen.moveTo(x - 15, base);
  pen.lineTo(x + 15, base);
  pen.lineTo(x, y + (up ? -13 : 13));
  pen.fill();
}

/** Jobs in lanes. */
function drawLanes(sheet: Sheet): void {
  const LEFT = 170;
  const { random } = sheet;
  sheet.heading(44, 40, 240, 13, 74);
  for (let i = 0; i < 9; i++) {
    const y = 122 + i * 68;
    sheet.words(44, y + 12, 100, 8, { ink: 0.4 });
    sheet.bar(LEFT, y + 42, WIDTH - 214, 2, tone(0.1), 1);
    let x = LEFT + random() * 90;
    while (x < WIDTH - 60) {
      const width = min(WIDTH - 48 - x, 40 + random() * 190);
      const urgent = random() < 0.2;
      const ink = urgent ? 0.9 : 0.24 + random() * 0.4;
      const phase = PHASE.first + (PHASE.range * (x + width / 2)) / WIDTH;
      sheet.bar(x, y, width, 32, tone(ink, urgent ? 1 : 0.5, phase), 8);
      x += width + 16 + random() * 90;
    }
  }
}

/** One for each screen, in the order of SCREENS (room.ts). */
const DRAWINGS = [drawChat, drawControlRoom, drawRanking, drawLanes];
const ACROSS = 2;

/** All four in one texture, two across and two down. Whoever asks for it frees it. */
export function drawScreens(): THREE.Texture {
  const [width, height] = [WIDTH * ACROSS, HEIGHT * ACROSS];
  const canvas = new OffscreenCanvas(width, height);
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('the bridge has no canvas to draw its screens on');
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, width, height);
  DRAWINGS.forEach((draw, i) => {
    pen.save();
    pen.translate((i % ACROSS) * WIDTH, floor(i / ACROSS) * HEIGHT);
    pen.beginPath();
    pen.rect(0, 0, WIDTH, HEIGHT);
    pen.clip();
    draw(new Sheet(pen, rng(11 + i * 5)));
    pen.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Where a screen's drawing is in the texture, counted from the bottom left as the shaders do. */
export const cellOf = (screen: number): Vec2 => [screen % ACROSS, 1 - floor(screen / ACROSS)];
