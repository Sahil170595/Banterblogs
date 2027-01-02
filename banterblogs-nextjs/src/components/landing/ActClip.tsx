'use client';

import { useEffect, useRef, useState, type ComponentType } from 'react';
import { afterLoad } from './afterLoad';
import { PORTRAIT_QUERY, REDUCED_MOTION_QUERY, allowsClip, readClipSignals } from './filmGate';
import type { ActClips, Clip } from './media';

// a clip's player is put in when its act is within a screen of the view; the
// clip itself loads once the act is on (ClipPlayer.tsx)
const NEAR_MARGIN = '100% 0px';

interface ActClipProps {
  clips: ActClips;
}

type Player = ComponentType<{ clip: Clip }>;

/** An act's short loop over its still, for touch devices (filmGate.ts decides who gets it). */
export function ActClip({ clips }: ActClipProps) {
  const marker = useRef<HTMLDivElement>(null);
  const [clip, setClip] = useState<Clip | null>(null);
  const [Player, setPlayer] = useState<Player | null>(null);
  const wanted = clip !== null;

  useEffect(() => {
    const section = marker.current?.closest('section') ?? marker.current;
    if (!section || typeof IntersectionObserver === 'undefined') return;
    let near = false;
    const decide = () => {
      const orientation = window.matchMedia(PORTRAIT_QUERY).matches ? 'portrait' : 'landscape';
      setClip((near && allowsClip(readClipSignals()) && clips[orientation]) || null);
    };
    let observer: IntersectionObserver | undefined;
    const cancel = afterLoad(() => {
      observer = new IntersectionObserver(
        ([entry]) => {
          // once it is in, it stays: the player pauses it out of view
          if (!entry.isIntersecting || near) return;
          near = true;
          decide();
        },
        { rootMargin: NEAR_MARGIN },
      );
      observer.observe(section);
    });
    // a turned phone, or motion turned off mid-visit
    const queries = [PORTRAIT_QUERY, REDUCED_MOTION_QUERY].map((query) => window.matchMedia(query));
    queries.forEach((query) => query.addEventListener('change', decide));
    return () => {
      cancel();
      observer?.disconnect();
      queries.forEach((query) => query.removeEventListener('change', decide));
    };
  }, [clips]);

  // The player is only for the few who get a clip, so it is not in the page's
  // own script. Imported here and not with next/dynamic: that throws a failed
  // download into the page's error boundary, and the page is whole without it.
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    import('./ClipPlayer')
      .then(({ default: loaded }) => {
        if (!cancelled) setPlayer(() => loaded);
      })
      .catch((error: unknown) => console.warn('[landing] the clip player did not load; keeping the still', error));
    return () => {
      cancelled = true;
    };
  }, [wanted]);

  return (
    <div ref={marker} data-act-clip="">
      {clip && Player && <Player key={clip.sources[0]?.src} clip={clip} />}
    </div>
  );
}
