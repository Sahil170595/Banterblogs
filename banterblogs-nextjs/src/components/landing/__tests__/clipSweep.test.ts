import { expect, it } from 'vitest';
import { addressesIn, missingFrom } from '../../../../scripts/film/media.mjs';

// What a run of the render scripts removes when it has listed its files. Two of them may run side by side, and each
// writes all of its files before it lists them.

const at = (name: string) => ({ src: `/landing/film/${name}` });
const listing = (...names: string[]) => ({ echo: { stills: { portrait: { avif: [at('echo.avif')] } }, clip: { portrait: { frames: 2, sources: names.map(at) } } } });

it('is what it replaced, and not what came out the same', () => {
  const before = listing('echo-large.old.mp4', 'echo-small.same.mp4');
  const now = listing('echo-large.new.mp4', 'echo-small.same.mp4');
  expect(addressesIn(before)).toEqual(['echo.avif', 'echo-large.old.mp4', 'echo-small.same.mp4'].map((name) => at(name).src));
  // a file of another run is in neither, so nobody asks about it
  expect(missingFrom(now, addressesIn(before))).toEqual([at('echo-large.old.mp4').src]);
});
