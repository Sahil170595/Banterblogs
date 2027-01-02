import { FILM_LENGTH } from '@/components/landing/acts';
import type { EngineFilm } from '@/components/landing/film/engine/api';
import { startFilm } from '@/components/landing/film/engine/film';
import { LETTERING_FONTS } from '@/components/landing/film/materials/lettering';
import type { FilmTier } from '@/components/landing/film/types';
import { filmFacts } from '@/components/landing/filmFacts';

// The film without the page: what renders its stills and clips, and what its
// pictures are compared on. Everything is asked for in the address:
//   u      position in the film, from 0 to its length (acts.ts)
//   t      seconds of ambient time, which then stands still
//   still  =1: no smoothing, sway, blur or lights that come up, so a picture depends on u and t alone
//   tier   high or low; left out, the film measures the device
//   dpr    pixels to a CSS pixel; left out, the film adapts it

/** how often to look whether the last machine is in */
const READY_POLL_MS = 50;

declare global {
  interface Window {
    film?: EngineFilm;
    /** settles when every machine is in, or the film has failed */
    filmReady?: Promise<void>;
  }
}

const query = new URLSearchParams(window.location.search);
const numberOf = (name: string): number | undefined => {
  const value = Number.parseFloat(query.get(name) ?? '');
  return Number.isFinite(value) ? value : undefined;
};
const tierOf = (value: string | null): FilmTier | undefined =>
  value === 'high' || value === 'low' ? value : undefined;

/** The page letters the plates in a fallback rather than not at all. A picture that is kept must not be made that way. */
async function requireFonts(): Promise<void> {
  for (const font of LETTERING_FONTS) {
    // fonts.check() says yes to a family that nobody has declared; this comes back empty
    const faces = await document.fonts.load(font).catch((cause: unknown) => {
      throw new Error(`the typeface for the plates did not load: ${font}`, { cause });
    });
    if (faces.length === 0) throw new Error(`the harness has no typeface for the plates: ${font} (harness.html)`);
  }
}

async function start(): Promise<void> {
  await requireFonts();
  const canvas = document.querySelector<HTMLCanvasElement>('#film');
  if (!canvas) throw new Error('the harness has no canvas');
  let lost = false;
  const film = await startFilm({
    canvas,
    facts: filmFacts(),
    tier: tierOf(query.get('tier')),
    dpr: numberOf('dpr'),
    time: numberOf('t'),
    still: query.has('still'),
    onReady: () => {},
    onContextLost: () => {
      lost = true;
    },
    onFrame: () => {},
  });
  window.film = film;
  const fit = () => film.resize(window.innerWidth, window.innerHeight, numberOf('dpr') ?? window.devicePixelRatio);
  fit();
  window.addEventListener('resize', fit);
  film.jump(numberOf('u') ?? 0);
  while (film.readyThrough() < FILM_LENGTH) {
    if (lost) throw new Error('the film lost its context while it was loading');
    await new Promise((resolve) => setTimeout(resolve, READY_POLL_MS));
  }
}

window.filmReady = start();
window.filmReady.catch((error: unknown) => console.error('[film harness]', error));
