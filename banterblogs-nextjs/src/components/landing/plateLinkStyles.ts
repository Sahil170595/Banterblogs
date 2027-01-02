// The archive's plates in the landing's sheet, inside the film layout: the one
// link that is moved over the plate under the pointer, and the name beside it.
// filmPlates.ts sets every variable here.

export const PLATE_LINK_STYLES = `
  .plate-layer {
    position: sticky;
    top: 0;
    display: block;
    height: 100svh;
    margin-bottom: -100svh;
    overflow: hidden;
    pointer-events: none;
  }
  /* over the picture and under every word; the name is over their shade */
  .plate-link { z-index: 1; }
  .plate-names { z-index: 3; }
  /* the plate as it is seen, and the spot under the pointer: beside a plate or on who stands there it counts too */
  .plate-face, .plate-point { position: absolute; }
  .plate-face { inset: 0; clip-path: polygon(var(--face, 0 0)); }
  .plate-point { left: var(--at-x, 0); top: var(--at-y, 0); width: 0.75rem; height: 0.75rem; margin: -0.375rem 0 0 -0.375rem; }
  .plate-link[data-picked] :is(.plate-face, .plate-point) { pointer-events: auto; }

  .plate-label { position: absolute; top: 0; left: 0; width: max-content; max-width: 18rem; padding: 0.125rem 0 0.25rem 0.75rem; opacity: 0; }
  .plate-link[data-picked] + .plate-names .plate-label[data-placed] { opacity: 1; }
  .plate-label::before, .plate-label::after { content: ""; position: absolute; z-index: -1; }
  /* back to the corner of its plate */
  .plate-label::before { left: 0; width: 1px; height: calc(100% + var(--lead, 0px)); background: hsl(var(--primary)); }
  .plate-label[data-placed="under"]::before { bottom: 0; }
  .plate-label[data-placed="over"]::before { top: 0; }
  /* Its backing has no edge to see against the plates. Not blurred: the first blur on the page holds up a frame for 40 ms and more. */
  .plate-label::after {
    z-index: -2;
    inset: -1.25rem -2.75rem -1.25rem -1.5rem;
    background: linear-gradient(to right, transparent, hsl(var(--background) / 0.88) 1.25rem, hsl(var(--background) / 0.88) calc(100% - 2.25rem), transparent);
    mask-image: linear-gradient(to bottom, transparent, black 1.125rem, black calc(100% - 1.125rem), transparent);
  }
  html[data-motion="on"] .plate-label { transition: opacity var(--duration-fast) var(--ease-standard); }

  /* the last words leave the picture to the pointer, but for the words themselves */
  .act-text[data-act-text="this-site"] .act-copy { pointer-events: none; }
  .act-text[data-act-text="this-site"]:not([data-away]) .act-copy :is(h2, p, a) { pointer-events: auto; }

  /* on the way to a plate there is nothing but the picture */
  .landing[data-flying] :is(.act-track, .act-rail, .plate-names), .landing[data-flying]::after { opacity: 0; }
  html[data-motion="on"] .landing :is(.act-track, .act-rail, .plate-names) { transition: opacity var(--duration-fast) var(--ease-standard); }
`;
