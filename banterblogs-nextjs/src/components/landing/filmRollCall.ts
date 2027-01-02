import { CORE_ID, type SystemId } from '@/lib/ecosystem';
import type { FilmFrame, FilmLabel } from './film/types';
import { CLEAR, GAP, LEAD, ROLE_BELOW, railIn } from './rollCallRoom';

// The roll call on the page: each name stands at the end of a short line from
// its own machine, the sentence is told in step with the calls the film draws,
// and a name and its machine light each other. Written to the DOM directly, a
// frame at a time (filmPage.ts); rollCallStyles.ts draws what is set here.

/** A line at least this much to one side has its name beside it; a steeper one has it above or below. */
const BESIDE = 0.35;
/** A name keeps this far from the sides of the view, and from the links of the rail where there is one (ActRail.tsx). */
const MARGIN = 12;
/** A link is taller than its text, to be easy to hit: half the height of a line of type. */
const HALF_LINE = 10;
/** A pointer this near to the middle of a machine is on it, as a share of its size. */
const ON_IT = 0.8;
/** A name at less than this is on its way in or out: it is no link yet, nor is its machine. One that waits for its turn stands well above it (aside in film/acts/gateway.ts). */
const NAMED = 0.4;
/** So far, in px, a name that would hang into the heading is held up over it instead. */
const HELD_UP = 36;
/** A pointer over one of these means it, and not the picture behind it. */
const NOT_THE_PICTURE = 'a, button, h2, p';

interface Spot {
  x: number;
  y: number;
}
/** where a name stands in its list, how wide it is, and the line under it if it has one */
interface Place extends Spot {
  width: number;
  role: HTMLElement | null;
  roleWidth: number;
}
interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
/** where everything is laid out, before the names go to their machines */
interface Layout {
  names: Map<string, Place>;
  heading: Box | null;
}

export interface RollCall {
  /** Puts every name beside its machine and the sentence where it has got to. `shift`: of its words, in screens. */
  show(frame: Pick<FilmFrame, 'labels' | 'told'>, shift: number): void;
  /** Tells `light` which machine's name is pointed at or has the keyboard's focus; returns the undo. */
  follow(light: (id: SystemId | null) => void): () => void;
  /** The film no longer has the words: nothing of its last frame is left, neither a name nor a light. */
  clear(): void;
  dispose(): void;
}

const px = (value: number) => `${Math.round(value * 100) / 100}px`;
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high));
/** how much of `need` there is, 0 to 1 */
const share = (value: number, need: number) => clamp(value / need, 0, 1);

/** the link is what moves; the list item keeps its place */
const linkOf = (item: HTMLElement) => item.querySelector('a') ?? item;

/** where an element is laid out inside `ancestor`: no transform counts */
function boxOf(el: HTMLElement, ancestor: HTMLElement): Box {
  let [left, top] = [0, 0];
  for (let node: Element | null = el; node instanceof HTMLElement && node !== ancestor; node = node.offsetParent) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }
  return { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
}

function placeOf(item: HTMLElement, ancestor: HTMLElement): Place {
  const { left, right, top, bottom } = boxOf(linkOf(item), ancestor);
  const role = item.querySelector<HTMLElement>('[data-role]');
  return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, role, roleWidth: role?.offsetWidth ?? 0 };
}

/**
 * The middle of a name of this width whose line leaves its machine at `from`, and the end of that line, in px of a view
 * so wide, of which the rail takes `rail` at the right. `align`: how much of the difference between its two lines' widths
 * the lower one starts by. Without a direction the name stands on the point itself.
 */
export function besideMachine(
  from: Spot,
  lead: FilmLabel['lead'],
  { width, roleWidth, view, rail }: Pick<Place, 'width' | 'roleWidth'> & { view: number; rail: number },
): { name: Spot; end: Spot; align: number } {
  if (!lead) return { name: from, end: from, align: 0 };
  const [across, down] = lead;
  const isBeside = Math.abs(across) >= BESIDE;
  const end = { x: from.x + across * LEAD, y: from.y + down * LEAD };
  const below = down < 0 ? -GAP - (roleWidth > 0 ? ROLE_BELOW : HALF_LINE) : GAP + HALF_LINE;
  const x = isBeside ? end.x + Math.sign(across) * (width / 2 + GAP) : end.x;
  // the two lines begin, or end, or are centred together, whichever is nearest the machine
  const align = isBeside ? (across > 0 ? 0 : 1) : 0.5;
  // the lower one may be the longer
  const longer = Math.max(roleWidth - width, 0);
  const name = {
    x: clamp(x, MARGIN + width / 2 + longer * align, view - rail - MARGIN - width / 2 - longer * (1 - align)),
    y: isBeside ? end.y : end.y + below,
  };
  // a name held back by the side of the view keeps its line: that only gets shorter or longer
  return { name, end: { x: end.x + (isBeside ? name.x - x : 0), y: end.y }, align };
}

/**
 * How far a name is held up over the heading, in px, and how much of it can be shown there, 0 to 1: none of it where it
 * would lie on the heading all the same, or under the bottom of the view.
 */
export function roomFor(name: Spot, { width, roleWidth }: Pick<Place, 'width' | 'roleWidth'>, heading: Box | null, bottom: number): { up: number; shown: number } {
  const half = Math.max(width, roleWidth) / 2;
  const below = roleWidth > 0 ? ROLE_BELOW : HALF_LINE;
  const inView = share(bottom - name.y - below, CLEAR);
  if (!heading) return { up: 0, shown: inView };
  // beside it, or how far over its side
  const aside = Math.max(heading.left - (name.x + half), name.x - half - heading.right);
  const into = name.y + below + CLEAR - heading.top;
  if (aside >= CLEAR || into <= 0 || name.y - HALF_LINE - CLEAR >= heading.bottom) return { up: 0, shown: inView };
  const over = 1 - share(aside, CLEAR);
  return { up: Math.min(into, HELD_UP) * over, shown: inView * (1 - over * share(into - HELD_UP, CLEAR)) };
}

/** The machine under a point of the view: of two that overlap, the one whose middle is nearer for its size. */
export function machineAt(labels: readonly FilmLabel[], { x, y }: Spot, view: { width: number; height: number }): SystemId | null {
  let nearest = ON_IT;
  let found: SystemId | null = null;
  for (const { id, machine, opacity } of labels) {
    if (!machine || id === CORE_ID || opacity < NAMED) continue;
    const away = Math.hypot(x - machine.x * view.width, y - machine.y * view.height) / (machine.reach * view.height);
    if (away >= nearest) continue;
    nearest = away;
    found = id;
  }
  return found;
}

/** The roll call inside `root`, over a stage that fills the view; null where the page has none. */
export function createRollCall(root: HTMLElement, stage: HTMLElement): RollCall | null {
  const items = new Map([...root.querySelectorAll<HTMLElement>('[data-roll]')].map((el) => [el.dataset.roll as SystemId, el]));
  const words = [...items.values()][0]?.closest<HTMLElement>('[data-act-text]');
  if (!words) return null;
  const core = root.querySelector<HTMLElement>('[data-roll-core]');
  const phrases = [...root.querySelectorAll<HTMLElement>('[data-told]')];
  const heading = root.querySelector<HTMLElement>('[data-roll-heading]');

  let layout: Layout | null = null;
  const forgetLayout = new ResizeObserver(() => void (layout = null));
  [words, heading, ...items.values()].forEach((el) => el && forgetLayout.observe(el));

  let labels: readonly FilmLabel[] = [];
  let told = -1;
  let pointer: Spot | null = null;
  let hovered: SystemId | null = null;
  let focused: SystemId | null = null;
  let lit: SystemId | null = null;
  let light: ((id: SystemId | null) => void) | null = null;

  /** whose link this is */
  const systemOf = (target: Element | null): SystemId | null => {
    const item = target?.closest<HTMLElement>('[data-roll]');
    return item && root.contains(item) ? (item.dataset.roll as SystemId) : null;
  };

  /** the machine under the pointer, if it has its name to be pressed by */
  const underPointer = (): SystemId | null => {
    const id = pointer && machineAt(labels, pointer, { width: stage.offsetWidth, height: stage.offsetHeight });
    return id && items.get(id)?.hasAttribute('data-named') ? id : null;
  };

  /** lights whichever machine the reader is at, and its name */
  const point = () => {
    const next = labels.length === 0 ? null : (hovered ?? underPointer() ?? focused);
    if (next === lit) return;
    if (lit) items.get(lit)?.removeAttribute('data-lit');
    if (next) items.get(next)?.setAttribute('data-lit', '');
    lit = next;
    light?.(next);
  };

  const tell = (steps: number) => {
    if (steps === told) return;
    told = steps;
    phrases.forEach((phrase, i) => (phrase.dataset.told = String(i < steps)));
  };

  const unname = () => [...items.values(), core].forEach((el) => {
    el?.style.setProperty('--named', '0');
    el?.removeAttribute('data-named');
  });

  const place = (shift: number) => {
    layout ??= { names: new Map([...items].map(([id, item]) => [id, placeOf(item, words)])), heading: heading && boxOf(heading, words) };
    const [width, height] = [stage.offsetWidth, stage.offsetHeight];
    const rail = railIn(window.innerWidth);
    for (const { id, x, y, opacity, lead, machine } of labels) {
      const from = { x: x * width, y: (y - shift) * height };
      if (id === CORE_ID) {
        core?.style.setProperty('--x', px(from.x));
        core?.style.setProperty('--y', px(from.y));
        core?.style.setProperty('--named', String(opacity));
        continue;
      }
      const item = items.get(id);
      const at = layout.names.get(id);
      if (!item || !at) continue;
      const { name, end, align } = besideMachine(from, lead, { ...at, view: width, rail });
      // the words are not in the picture: they do not move with their shift
      const { up, shown } = roomFor(name, at, layout.heading, height);
      name.y -= up;
      const named = opacity * shown;
      item.style.setProperty('--x', px(name.x - at.x));
      item.style.setProperty('--y', px(name.y - at.y));
      item.style.setProperty('--named', String(named));
      item.toggleAttribute('data-named', named >= NAMED);
      at.role?.style.setProperty('--role-x', px((at.width - at.roleWidth) * align));
      if (machine) {
        item.style.setProperty('--hit-x', px(machine.x * width - name.x));
        item.style.setProperty('--hit-y', px((machine.y - shift) * height - name.y));
        item.style.setProperty('--hit', px(2 * ON_IT * machine.reach * height));
      }
      if (!lead) continue;
      const [across, down] = [end.x - from.x, end.y - up - from.y];
      item.style.setProperty('--lead-x', px(from.x - name.x));
      item.style.setProperty('--lead-y', px(from.y - name.y));
      item.style.setProperty('--lead-turn', `${Math.atan2(down, across).toFixed(4)}rad`);
      item.style.setProperty('--lead', Math.hypot(across, down).toFixed(2));
    }
  };

  return {
    show(frame, shift) {
      // a frame that says nothing of the roll call is not the film's: the names stay where they are
      if (frame.told === undefined && frame.labels.length === 0) return;
      const wasNamed = labels.length > 0;
      labels = frame.labels;
      tell(frame.told ?? 0);
      if (labels.length > 0) place(shift);
      else if (wasNamed) unname();
      point();
    },

    follow(onLight) {
      light = onLight;
      // over as well as move: a name or a machine moves on under a pointer that rests
      const onPointer = ({ target, clientX, clientY }: PointerEvent) => {
        const el = target instanceof Element ? target : null;
        // Not on a name: a machine's own part of its link is the picture too, as where machines overlap the nearer one
        // is meant, and so is the row that a name has left behind in the list.
        const isPicture = el?.closest('[data-hit]') != null || el?.closest(NOT_THE_PICTURE) == null;
        hovered = isPicture ? null : systemOf(el);
        pointer = isPicture ? { x: clientX, y: clientY } : null;
        point();
      };
      const onLeave = () => {
        pointer = hovered = null;
        point();
      };
      const onFocus = ({ target }: FocusEvent) => {
        // a name that was clicked keeps the focus, unseen: back from its page the reader is not at it any more
        focused = target instanceof Element && target.matches(':focus-visible') ? systemOf(target) : null;
        point();
      };
      const onBlur = () => {
        focused = null;
        point();
      };
      window.addEventListener('pointermove', onPointer, { passive: true });
      window.addEventListener('pointerover', onPointer, { passive: true });
      document.documentElement.addEventListener('pointerleave', onLeave);
      words.addEventListener('focusin', onFocus);
      words.addEventListener('focusout', onBlur);
      return () => {
        window.removeEventListener('pointermove', onPointer);
        window.removeEventListener('pointerover', onPointer);
        document.documentElement.removeEventListener('pointerleave', onLeave);
        words.removeEventListener('focusin', onFocus);
        words.removeEventListener('focusout', onBlur);
        pointer = hovered = focused = null;
        point();
        light = null;
      };
    },

    clear() {
      labels = [];
      unname();
      tell(0);
      point();
    },

    dispose: () => forgetLayout.disconnect(),
  };
}
