// The rail of acts in the landing's sheet (ActRail.tsx): ticks at the edge of a
// wide screen, their names once it is pointed at or holds the focus.

export const ACT_RAIL_STYLES = `
.act-rail { display: none; }

@media (min-width: 1024px) and (pointer: fine) {
  .act-rail {
    position: fixed;
    top: 50%;
    right: 0;
    z-index: 3;
    display: block;
    transform: translateY(-50%);
  }
  /* its target is the tick, out to the edge of the screen */
  .act-rail a { position: relative; padding-right: 1.5rem; }
  /* its backing, under the names only: at rest the band of stars runs on to
     the edge of the screen, and each tick has a dark rim of its own */
  .act-rail::after {
    content: "";
    pointer-events: none;
    mask-image: linear-gradient(to bottom, transparent, black 4rem, black calc(100% - 4rem), transparent);
    position: absolute;
    inset: -3.75rem 0 -3.75rem auto;
    z-index: -1;
    width: 15rem;
    background: linear-gradient(to left, hsl(var(--background) / 0.94), hsl(var(--background) / 0.8) 55%, transparent);
    opacity: 0;
    transition: opacity var(--duration-base) var(--ease-standard);
  }
  .act-rail:is(:hover, :focus-within)::after { opacity: 1; }
  /* unseen, a name takes no click meant for the words behind it */
  .act-rail-name {
    position: absolute;
    right: 100%;
    padding-right: 0.25rem;
    white-space: nowrap;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--duration-base) var(--ease-standard);
  }
  .act-rail:is(:hover, :focus-within) .act-rail-name { opacity: 1; pointer-events: auto; }
  .act-rail-tick { transform: scaleX(0.4); transform-origin: right; box-shadow: 0 0 0 2px hsl(var(--background) / 0.8), 0 0 5px 3px hsl(var(--background) / 0.55); }
  .act-rail a:is(:hover, :focus-visible) .act-rail-tick { transform: scaleX(0.7); }
  .act-rail a[aria-current] .act-rail-tick { transform: none; }
}

html[data-motion="on"] .act-rail-tick { transition: transform var(--duration-base) var(--ease-strong-out), background-color var(--duration-base) var(--ease-standard); }
`;
