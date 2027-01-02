// Chrome builds a shader the first time it paints each kind of gradient, and
// while it does, the film stands still: a third of a second at the first
// caption, and again in the roll call. So every kind that lies behind the words
// is painted once, too faint to see, while the film loads behind its still.
//
// A kind is the gradient (up to four stops, up to eight, radial), whether its
// box lies on whole pixels, and whether it is itself see-through.

const KINDS = 3;
const PLACES = 2;
const STRENGTHS = 2;
const BOXES = Array.from({ length: KINDS * PLACES * STRENGTHS }, (_, i) => i);

/** Inside the film layout. The boxes take turns: a gradient by threes, a place by twos, a strength by halves. */
export const PAINT_AHEAD_STYLES = `
  .landing[data-film="loading"] .paint-ahead { display: flex; position: fixed; top: 0; left: 0; opacity: var(--scene-loading-opacity); pointer-events: none; }
  .paint-ahead i { --ink: hsl(var(--background) / 0.9); width: 0.5rem; height: 0.5rem; background: radial-gradient(closest-side, var(--ink), transparent); }
  .paint-ahead i:nth-child(3n+1) { background: linear-gradient(var(--ink), transparent 80%); }
  .paint-ahead i:nth-child(3n+2) { background: linear-gradient(var(--ink), transparent 20%, var(--ink) 40%, transparent 60%, var(--ink) 80%, transparent); }
  .paint-ahead i:nth-child(2n) { transform: translate(0.4px, 0.4px); }
  .paint-ahead i:nth-child(n+7) { opacity: 0.5; }
`;

export function PaintAhead() {
  return (
    <div className="paint-ahead" aria-hidden="true">
      {BOXES.map((box) => (
        <i key={box} />
      ))}
    </div>
  );
}
