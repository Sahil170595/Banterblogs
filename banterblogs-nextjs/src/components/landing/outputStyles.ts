// The landing where its pictures cannot carry it: on paper, and in the
// reader's own colours. Last in the sheet; the film layout is not on paper at
// all (filmLayoutStyles.ts).

export const OUTPUT_STYLES = `
/* the words alone, act after act: pinned ones would be printed on every page */
@media print {
  /* some print the backgrounds as well; the margins of a sheet take their colour from the scheme */
  html:has(.landing) { --background: 0 0% 100%; color-scheme: light; }
  body:has(.landing) header { position: static; }
  /* and the light behind the header, which would end with it in a hard line */
  main:has(.landing)::after,
  .landing :is(.landing-header-shade, .act-still, .act-shade, .motion-control, .act-rail),
  .landing :is(.act-copy, .act-archive, .roll-call)::before { display: none; }
  .landing :is(.act, .act-track, .act-text) { display: block; min-height: 0; padding: 0; }
  /* room over a heading's letters, which stand out of its line and would stay behind on the sheet before */
  .landing .act { margin-bottom: 1.5rem; padding-top: 1rem; break-inside: avoid; }
  .landing .roll-call-words { flex-flow: column; align-items: start; }
  body:has(.landing) header *, .landing .act-copy * { color: black; text-shadow: none; transition: none; }
}

/* the browser backs text with the reader's colour, but not an icon; and a
   tick of the rail is a background and a shadow, which it takes away */
@media (forced-colors: active) {
  .landing-header-shade { height: 4.5rem; background: Canvas; }
  .landing-header-shade::before { display: none; }
  .landing .act-copy svg { background: Canvas; }
  .act-rail-tick { forced-color-adjust: none; background: CanvasText; outline: 1px solid Canvas; }
  .act-rail a[aria-current] .act-rail-tick { background: Highlight; }
}
`;
