// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CORE_ID } from '@/lib/ecosystem';
import { contrast, over, token, type Rgb } from '@/test/contrast';
import { GATEWAY_BODY } from '../actCopy';
import { gateway } from '../film/acts';
import type { FilmLabel } from '../film/types';
import { besideMachine, createRollCall, machineAt, roomFor, type RollCall } from '../filmRollCall';
import { GATEWAY_PHRASES } from '../rollCallCopy';
import { RAIL } from '../rollCallRoom';

// The roll call's names beside their machines, and the two lighting each other.

const VIEW = { width: 1000, height: 800 };
const NAME = { width: 100, roleWidth: 0, view: VIEW.width, rail: 0 };

describe('the sentence', () => {
  it('is the same one in its phrases', () => {
    expect(GATEWAY_PHRASES.join('')).toBe(GATEWAY_BODY);
  });
});

describe('a name beside its machine', () => {
  const from = { x: 500, y: 400 };

  it('stands on the point itself when there is no line', () => {
    expect(besideMachine(from, undefined, NAME).name).toEqual(from);
  });

  it('begins where a line to the right ends, and ends where one to the left does', () => {
    const right = besideMachine(from, [1, 0], NAME);
    expect(right.end.x).toBeGreaterThan(from.x);
    expect(right.name.x - NAME.width / 2).toBeGreaterThan(right.end.x);
    expect(right.name.y).toBe(from.y);
    const left = besideMachine(from, [-1, 0], NAME);
    expect(left.name.x + NAME.width / 2).toBeLessThan(left.end.x);
    expect([right.align, left.align]).toEqual([0, 1]);
  });

  it('hangs under a line that goes down, and leaves room for its second line over one that goes up', () => {
    expect(besideMachine(from, [0, 1], NAME).name).toMatchObject({ x: from.x });
    expect(besideMachine(from, [0, 1], NAME).name.y).toBeGreaterThan(besideMachine(from, [0, 1], NAME).end.y);
    const alone = besideMachine(from, [0, -1], NAME).name.y;
    const withRole = besideMachine(from, [0, -1], { ...NAME, roleWidth: 80 }).name.y;
    expect(alone).toBeLessThan(from.y);
    expect(withRole).toBeLessThan(alone);
  });

  it('never leaves the view: near its side the line gets shorter', () => {
    const { name, end } = besideMachine({ x: 960, y: 400 }, [1, 0], { ...NAME, view: 1000 });
    expect(name.x + NAME.width / 2).toBeLessThanOrEqual(1000);
    expect(end.x).toBeLessThan(name.x - NAME.width / 2);
  });

  it('keeps clear of the rail in a window that has one', () => {
    const { name } = besideMachine({ x: 1420, y: 400 }, [1, 0], { ...NAME, view: 1440, rail: 56 });
    expect(name.x + NAME.width / 2).toBeLessThanOrEqual(1440 - 56);
  });
});

const label = (id: FilmLabel['id'], x: number, y: number, over: Partial<FilmLabel> = {}): FilmLabel => ({
  id,
  x,
  y,
  opacity: 1,
  lead: [1, 0],
  machine: { x, y, reach: 0.1 },
  ...over,
});

describe('a second line that is longer than the name', () => {
  const long = { ...NAME, roleWidth: 160 };
  const reachOf = ({ name, align }: ReturnType<typeof besideMachine>) => {
    const left = name.x - long.width / 2 + (long.width - long.roleWidth) * align;
    return [left, left + long.roleWidth];
  };

  it('stays in the view with it, at both sides', () => {
    for (const lead of [[1, 0], [-1, 0], [0, 1]] as const) {
      for (const x of [5, 500, 995]) {
        const [left, right] = reachOf(besideMachine({ x, y: 400 }, lead, long));
        expect(left, `${lead} at ${x}`).toBeGreaterThan(0);
        expect(right, `${lead} at ${x}`).toBeLessThan(VIEW.width);
      }
    }
  });
});

describe('the machine under the pointer', () => {
  const labels = [label('echo', 0.2, 0.5), label('banterpacks', 0.3, 0.5, { machine: { x: 0.3, y: 0.5, reach: 0.25 } })];

  it('is the one whose middle is nearer for its size, where two overlap', () => {
    expect(machineAt(labels, { x: 200, y: 400 }, VIEW)).toBe('echo');
    expect(machineAt(labels, { x: 320, y: 420 }, VIEW)).toBe('banterpacks');
  });

  it('is none in the open sky, nor one that is not there', () => {
    expect(machineAt(labels, { x: 900, y: 100 }, VIEW)).toBeNull();
    expect(machineAt([label('echo', 0.2, 0.5, { opacity: 0 })], { x: 200, y: 400 }, VIEW)).toBeNull();
  });

  it('is also one whose name waits for its turn', () => {
    const waiting = gateway.lineUp.calls.aside.name;
    expect(machineAt([label('echo', 0.2, 0.5, { opacity: waiting })], { x: 200, y: 400 }, VIEW)).toBe('echo');
  });
});

describe('a name that waits for its turn', () => {
  const WCAG_AA_NORMAL_TEXT = 4.5;
  /** what the letters stand on at the worst moment of the live film, in laptop windows: bright stars, under their own dark edge */
  const STARS: Rgb = [0.36, 0.36, 0.36];

  it('stands back, and can still be read', () => {
    const waiting = gateway.lineUp.calls.aside.name;
    expect(waiting).toBeLessThan(1);
    expect(contrast(over(token('foreground'), waiting, STARS), STARS)).toBeGreaterThan(WCAG_AA_NORMAL_TEXT);
  });
});

describe('the room a name has beside the heading', () => {
  const HEADING = { left: 100, right: 500, top: 600, bottom: 760 };
  const ALONE = { width: 100, roleWidth: 0 };
  const room = (x: number, y: number, size = ALONE) => roomFor({ x, y }, size, HEADING, VIEW.height);

  it('is all of it where it stands clear, above it or beside it', () => {
    expect(room(300, 400)).toEqual({ up: 0, shown: 1 });
    expect(room(700, 680)).toEqual({ up: 0, shown: 1 });
    expect(roomFor({ x: 300, y: 680 }, ALONE, null, VIEW.height)).toEqual({ up: 0, shown: 1 });
  });

  it('is made over it for a name that would hang into it, second line and all', () => {
    const { up, shown } = room(300, 590);
    expect(590 - up).toBeLessThan(HEADING.top - 10);
    expect(shown).toBe(1);
    expect(room(300, 575, { width: 100, roleWidth: 80 }).up).toBeGreaterThan(room(300, 575).up);
  });

  it('is none on the heading, nor under the bottom of the view', () => {
    expect(room(300, 680).shown).toBe(0);
    expect(room(700, VIEW.height).shown).toBe(0);
  });

  it('never jumps: a name on its way past the heading fades and moves with it', () => {
    for (const path of [(t: number) => room(300, 500 + 200 * t), (t: number) => room(300 + 400 * t, 610)]) {
      let last = path(0);
      for (let t = 0; t <= 1; t += 0.005) {
        const next = path(t);
        expect(Math.abs(next.up - last.up)).toBeLessThan(5.5);
        expect(Math.abs(next.shown - last.shown)).toBeLessThan(0.2);
        last = next;
      }
    }
  });
});

describe('the roll call on the page', () => {
  let rollCall: RollCall;
  let light: ReturnType<typeof vi.fn<(id: string | null) => void>>;
  let undo: () => void;
  const item = (id: string) => document.querySelector<HTMLElement>(`[data-roll="${id}"]`)!;
  const read = (id: string, property: string) => item(id).style.getPropertyValue(property);
  const point = (type: string, target: Element, clientX: number, clientY: number) =>
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY }));
  const move = (target: Element, clientX: number, clientY: number) => point('pointermove', target, clientX, clientY);

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    document.body.innerHTML = `
      <div id="root"><div id="stage"></div><div data-act-text="gateway">
        <p><span data-told="false">a</span><span data-told="false">b</span></p>
        <ul><li data-roll="echo"><a href="/echo">Echo<span data-hit=""></span></a><span data-role=""></span></li><li data-roll="this-site"><a href="/">This Site</a></li></ul>
        <p data-roll-core="">Chimera</p>
      </div></div>`;
    const stage = document.getElementById('stage')!;
    Object.defineProperties(stage, { offsetWidth: { value: VIEW.width }, offsetHeight: { value: VIEW.height } });
    rollCall = createRollCall(document.getElementById('root')!, stage)!;
    light = vi.fn();
    undo = rollCall.follow(light);
  });
  afterEach(() => {
    undo();
    rollCall.dispose();
    vi.unstubAllGlobals();
  });

  const LABELS = [label('echo', 0.2, 0.5), label('this-site', 0.8, 0.5), label(CORE_ID, 0.5, 0.3, { lead: undefined, machine: undefined, opacity: 0.4 })];

  it('draws the line back from the name to its machine', () => {
    rollCall.show({ labels: LABELS, told: 0 }, 0);
    expect(read('echo', '--named')).toBe('1');
    // the line starts left of the middle of a name that stands to the right
    expect(parseFloat(read('echo', '--lead-x'))).toBeLessThan(0);
    expect(parseFloat(read('echo', '--lead'))).toBeGreaterThan(0);
    expect(document.querySelector<HTMLElement>('[data-roll-core]')!.style.getPropertyValue('--named')).toBe('0.4');
  });

  it('keeps a name clear of the rail that a scrollbar makes the page have', () => {
    const atTheSide = () => {
      rollCall.show({ labels: [label('echo', 0.99, 0.5)], told: 0 }, 0);
      return parseFloat(read('echo', '--x'));
    };
    vi.stubGlobal('innerWidth', RAIL.from - 1);
    const without = atTheSide();
    vi.stubGlobal('innerWidth', RAIL.from);
    expect(without - atTheSide()).toBe(RAIL.width);
  });

  it('tells the sentence phrase by phrase, and takes it back', () => {
    const told = () => [...document.querySelectorAll<HTMLElement>('[data-told]')].map(({ dataset }) => dataset.told);
    rollCall.show({ labels: LABELS, told: 1 }, 0);
    expect(told()).toEqual(['true', 'false']);
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    expect(told()).toEqual(['true', 'true']);
    rollCall.show({ labels: LABELS, told: 0 }, 0);
    expect(told()).toEqual(['false', 'false']);
  });

  it('takes the names away with the last frame that has any', () => {
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    // a jump of the page says nothing about them
    rollCall.show({ labels: [] }, 0);
    expect(read('echo', '--named')).toBe('1');
    rollCall.show({ labels: [], told: 5 }, 0);
    expect(read('echo', '--named')).toBe('0');
  });

  it('lights the machine of the name that is pointed at', () => {
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    move(item('echo').querySelector('a')!, 990, 10);
    expect(light).toHaveBeenLastCalledWith('echo');
    expect(item('echo').hasAttribute('data-lit')).toBe(true);
    move(document.body, 990, 10);
    expect(light).toHaveBeenLastCalledWith(null);
    expect(item('echo').hasAttribute('data-lit')).toBe(false);
  });

  it('lights the name of the machine that is pointed at, also when the picture moves under a pointer at rest', () => {
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    move(document.body, 800, 400);
    expect(item('this-site').hasAttribute('data-lit')).toBe(true);
    rollCall.show({ labels: [label('echo', 0.8, 0.5), label('this-site', 0.2, 0.5)], told: 5 }, 0);
    expect(item('this-site').hasAttribute('data-lit')).toBe(false);
    expect(light).toHaveBeenLastCalledWith('echo');
  });

  it('gives the row a name has left to nobody', () => {
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    move(item('echo'), 990, 10);
    expect(light).not.toHaveBeenCalled();
    // over another machine it is that machine that is pointed at
    move(item('echo'), 800, 400);
    expect(light).toHaveBeenLastCalledWith('this-site');
  });

  it('lets go of a name that has moved away from a pointer at rest', () => {
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    move(item('echo').querySelector('a')!, 990, 10);
    // the browser says what is there now, with no movement at all
    point('pointerover', document.body, 990, 10);
    expect(item('echo').hasAttribute('data-lit')).toBe(false);
    expect(light).toHaveBeenLastCalledWith(null);
  });

  it('lays the link of the machine that is pointed at over it, and hands on to a nearer one', () => {
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    // from the middle of the name to the middle of the machine, which is to the left of it
    expect(parseFloat(read('echo', '--hit-x'))).toBeLessThan(0);
    expect(parseFloat(read('echo', '--hit-y'))).toBe(0);
    expect(parseFloat(read('echo', '--hit'))).toBeGreaterThan(0);
    move(item('echo').querySelector('[data-hit]')!, 200, 400);
    expect(light).toHaveBeenLastCalledWith('echo');
    move(item('echo').querySelector('[data-hit]')!, 800, 400);
    expect(light).toHaveBeenLastCalledWith('this-site');
  });

  it('lights nothing for a pointer over the words, though a machine is behind them', () => {
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    move(document.querySelector('p')!, 800, 400);
    expect(light).not.toHaveBeenCalled();
  });

  it('makes a name a link only while it can be read', () => {
    rollCall.show({ labels: [label('echo', 0.2, 0.5, { opacity: 0.1 }), label('this-site', 0.8, 0.5, { opacity: 0.5 })], told: 0 }, 0);
    expect(item('echo').hasAttribute('data-named')).toBe(false);
    expect(item('this-site').hasAttribute('data-named')).toBe(true);
  });

  it('keeps nothing of the last frame once the film has no words: the list on the still does not light up', () => {
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    move(document.body, 200, 400);
    expect(item('echo').hasAttribute('data-lit')).toBe(true);
    rollCall.clear();
    expect(light).toHaveBeenLastCalledWith(null);
    expect(read('echo', '--named')).toBe('0');
    move(document.body, 201, 400);
    expect(document.querySelector('[data-lit], [data-named], [data-told="true"]')).toBeNull();
  });

  it('forgets the focus a click has left on a name', () => {
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    const link = item('this-site').querySelector('a')!;
    vi.spyOn(link, 'matches').mockReturnValue(false);
    link.focus();
    expect(light).not.toHaveBeenCalled();
  });

  it('lights the machine of a name that has the focus', () => {
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    item('this-site').querySelector('a')!.focus();
    expect(light).toHaveBeenLastCalledWith('this-site');
    item('this-site').querySelector('a')!.blur();
    expect(light).toHaveBeenLastCalledWith(null);
  });

  it('lights nothing outside the roll call, and lets go when the film does', () => {
    move(document.body, 200, 400);
    expect(light).not.toHaveBeenCalled();
    rollCall.show({ labels: LABELS, told: 5 }, 0);
    expect(light).toHaveBeenLastCalledWith('echo');
    undo();
    expect(light).toHaveBeenLastCalledWith(null);
    move(document.body, 800, 400);
    expect(light).toHaveBeenCalledTimes(2);
  });
});
