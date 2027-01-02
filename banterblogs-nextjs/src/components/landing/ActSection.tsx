import type { ReactNode } from 'react';
import { NAV_RECEDE_SCOPE_ATTRIBUTE } from '@/components/motion/navRecede';
import { ActClip } from './ActClip';
import { ACTS, type Act } from './acts';
import { FilmStill } from './FilmStill';
import { StillNames } from './StillNames';
import { actStyle } from './landingStylesheet';
import { clipsOf } from './media';

// a followed link recedes the words around it; the picture stays lit
const RECEDE_SCOPE = { [NAV_RECEDE_SCOPE_ATTRIBUTE]: '' };

/** the id of the heading that names an act's section */
export const actHeadingId = (act: Act) => `${act.id}-heading`;

interface ActSectionProps {
  act: Act;
  children: ReactNode;
}

/** One act: its still, and its words over it on their own track. */
export function ActSection({ act, children }: ActSectionProps) {
  const clips = clipsOf(act.id);
  return (
    <section id={act.id} data-act={act.id} aria-labelledby={actHeadingId(act)} className="act" style={actStyle(act)}>
      <FilmStill act={act.id} first={act === ACTS[0]}>
        {clips && <ActClip clips={clips} />}
        {act.id === 'gateway' && <StillNames />}
      </FilmStill>
      <div className="act-track">
        <div className="act-text" data-act-text={act.id} data-side={act.captionSide}>
          <div className="act-shade" aria-hidden="true" />
          <div {...RECEDE_SCOPE} className="act-copy">
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
