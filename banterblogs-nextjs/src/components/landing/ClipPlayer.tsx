'use client';

import { useEffect, useRef, useState } from 'react';
import { createClipPlayback } from './clipPlayback';
import { addMover, landingMotion, restoreMotionPaused, subscribePaused } from './landingMotion';
import type { Clip, ClipSource } from './media';
import { onNavigationAway } from './navigationAway';

// A clip over its still, which stays underneath. It is transparent until it
// can play to its end (clipPlayback.ts), then fades in. It loads and plays
// only while its act is in view and motion is on.

const BITS_PER_BYTE = 8;
/**
 * The band of the view an act is in while its still is the one on screen: a still comes in as its act passes 0.3 of the
 * way down (filmPage.ts), and its clip starts a little before. By the whole view, the acts above and below played too,
 * unseen: they touch its edges, and a phone's folded toolbar uncovers more of the next.
 */
const STILL_ON_SCREEN = '-30% 0px -50%';

/**
 * The clip's sources with those this device decodes in hardware first, in the
 * manifest's order: the first is the best file, but an older phone has a
 * decoder for the small one alone, and would run the other on its CPU for as
 * long as it loops. Where the CPU has to do it, the smallest picture is first.
 */
async function orderByDecodeCost(clip: Clip): Promise<ClipSource[]> {
  const seconds = clip.frames / clip.fps;
  const results = await Promise.all(
    clip.sources.map((source) =>
      navigator.mediaCapabilities
        .decodingInfo({
          type: 'file',
          video: {
            contentType: source.type,
            width: source.width,
            height: source.height,
            bitrate: Math.round((source.bytes * BITS_PER_BYTE) / seconds),
            framerate: clip.fps,
          },
        })
        .catch((error: unknown) => {
          console.warn('[landing] could not query how this device decodes a clip', source.type, error);
          return null;
        }),
    ),
  );
  const efficient = clip.sources.filter((_, index) => results[index]?.supported && results[index]?.powerEfficient);
  const onCpu = clip.sources.filter((source) => !efficient.includes(source)).sort((a, b) => a.width * a.height - b.width * b.height);
  return [...efficient, ...onCpu];
}

export default function ClipPlayer({ clip }: { clip: Clip }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // without MediaCapabilities the manifest's order stands, at once
  const [sources, setSources] = useState<ClipSource[] | null>(() =>
    typeof navigator.mediaCapabilities?.decodingInfo === 'function' ? null : clip.sources,
  );
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (sources !== null) return;
    let cancelled = false;
    orderByDecodeCost(clip)
      .catch((error: unknown) => {
        console.warn('[landing] could not weigh the clip codecs; keeping the manifest order', error);
        return clip.sources;
      })
      .then((ordered) => {
        if (!cancelled) setSources(ordered);
      });
    return () => {
      cancelled = true;
    };
  }, [sources, clip]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || sources === null) return;
    restoreMotionPaused();
    // read by event handlers without a render: a navigation's click task stays short
    const now = { inView: false, hidden: false, leaving: false, failed: false };
    let stopMoving: (() => void) | undefined;
    const offerStop = () => {
      // the stop control is offered for as long as there is a clip to stop here
      if (now.inView && !now.failed) {
        stopMoving ??= addMover();
        return;
      }
      stopMoving?.();
      stopMoving = undefined;
    };
    const playback = createClipPlayback(video, sources, {
      onShown: setShown,
      onFailed: () => {
        now.failed = true;
        offerStop();
      },
    });
    const sync = () => {
      offerStop();
      playback.follow({ inView: now.inView, mayMove: !landingMotion.paused && !now.hidden && !now.leaving });
    };

    const onVisibility = () => {
      now.hidden = document.visibilityState === 'hidden';
      sync();
    };
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);

    const observer = new IntersectionObserver(
      ([entry]) => {
        now.inView = entry.isIntersecting;
        sync();
      },
      { rootMargin: STILL_ON_SCREEN },
    );
    // the section, not the still: the still is pinned before its act arrives
    observer.observe(video.closest('section') ?? video);

    const undo = [
      subscribePaused(sync),
      // the decoder goes to the next page; one that never replaces this page gives it back
      onNavigationAway((leaving) => {
        now.leaving = leaving;
        sync();
      }),
    ];
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      observer.disconnect();
      undo.forEach((undoOne) => undoOne());
      stopMoving?.();
      playback.dispose();
    };
  }, [sources]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{ opacity: shown ? 1 : 0, transition: 'opacity var(--duration-morph) var(--ease-strong-out)' }}
    >
      <video
        ref={videoRef}
        muted
        playsInline
        loop
        autoPlay={false}
        preload="none"
        width={clip.width}
        height={clip.height}
        disablePictureInPicture
        disableRemotePlayback
        tabIndex={-1}
      />
    </div>
  );
}
