import type { ReactNode } from 'react';
import type { ActId } from './acts';
import { PORTRAIT_QUERY } from './filmGate';
import { stillsOf, type Orientation, type Still, type StillFile, type StillFormat } from './media';

// One act's still, pinned behind its section (actStyles.ts). It fills
// the view from its top in portrait and from its centre in landscape, so the
// image is as wide as the view, or wider where the view is narrower than it.

const PERCENT = 100;
const srcSet = (files: StillFile[]) => files.map((file) => `${file.src} ${file.width}w`).join(', ');
const largest = (files: StillFile[]) => files[files.length - 1];

function sizes(still: Still): string {
  const { width, height } = largest(still.avif);
  return `max(100vw, ${Math.ceil((width / height) * PERCENT)}vh)`;
}

function source(orientation: Orientation, format: StillFormat, still: Still) {
  const { width, height } = largest(still[format]);
  return (
    <source
      key={`${orientation}-${format}`}
      media={orientation === 'portrait' ? PORTRAIT_QUERY : undefined}
      type={`image/${format}`}
      srcSet={srcSet(still[format])}
      sizes={sizes(still)}
      width={width}
      height={height}
    />
  );
}

/**
 * The first act's still is the page's LCP image: each orientation's AVIF is
 * preloaded for the viewports that show it. A browser without AVIF skips
 * both and finds the WebP in the markup.
 */
function Preloads({ stills }: { stills: Record<Orientation, Still> }) {
  return (['portrait', 'landscape'] as const).map((orientation) => (
    <link
      key={orientation}
      rel="preload"
      as="image"
      type="image/avif"
      media={orientation === 'portrait' ? PORTRAIT_QUERY : `not all and ${PORTRAIT_QUERY}`}
      imageSrcSet={srcSet(stills[orientation].avif)}
      imageSizes={sizes(stills[orientation])}
      fetchPriority="high"
    />
  ));
}

interface FilmStillProps {
  act: ActId;
  /** the act the page opens on */
  first?: boolean;
  /** what plays over the still (ActClip) */
  children?: ReactNode;
}

export function FilmStill({ act, first = false, children }: FilmStillProps) {
  const stills = stillsOf(act);
  const fallback = largest(stills.landscape.webp);
  return (
    <div className="act-still" data-still={act} aria-hidden="true">
      {first && <Preloads stills={stills} />}
      <div className="act-frame">
        <picture>
          {source('portrait', 'avif', stills.portrait)}
          {source('portrait', 'webp', stills.portrait)}
          {source('landscape', 'avif', stills.landscape)}
          <img
            src={fallback.src}
            srcSet={srcSet(stills.landscape.webp)}
            sizes={sizes(stills.landscape)}
            width={fallback.width}
            height={fallback.height}
            alt=""
            loading={first ? undefined : 'lazy'}
            fetchPriority={first ? 'high' : 'low'}
            // a synchronous decode would hold the first paint (and the headline) back
            decoding="async"
            draggable={false}
            className="select-none"
          />
        </picture>
        {children}
      </div>
    </div>
  );
}
