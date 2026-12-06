'use client';

import { useRef, type MouseEvent } from 'react';
import { ArrowUpRight, Maximize2, X } from 'lucide-react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { POSTER_SIZE, POSTER_THUMB_SIZE, type Poster } from '@/lib/papers';

export interface PosterViewerProps {
  poster: Poster;
  /** the paper's title, for the controls' names */
  title: string;
  className?: string;
}

/**
 * A paper's poster: its picture on the card, and the readable image over the
 * page when that is pressed (a modal <dialog>, .poster-dialog in globals.css).
 * The full image is lazy, so it is fetched when the dialog first opens, over
 * the thumbnail it sharpens. Positioned, so the picture stays pressable over
 * an interactive card's stretched link.
 */
export function PosterViewer({ poster, title, className }: PosterViewerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  // the dialog fills the screen, so a click that lands on it missed the poster
  const closeOutside = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  };
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`View the poster for ${title}`}
        onClick={() => dialog.current?.showModal()}
        className={cn('poster-thumb group/poster relative block w-full overflow-hidden rounded-lg', className)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a pre-sized static file; no optimizer route needed */}
        <img src={poster.thumb} {...POSTER_THUMB_SIZE} alt="" loading="lazy" decoding="async" className="block h-full w-full object-cover object-top" />
        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-background/90 px-2.5 py-1 text-label-13 font-medium text-foreground">
          <Maximize2 aria-hidden="true" className="h-3.5 w-3.5" />
          Poster
        </span>
      </button>
      <dialog ref={dialog} aria-label={`Poster: ${title}`} onClick={closeOutside} className="poster-dialog">
        <div className="poster-dialog-bar">
          <ButtonLink href={poster.src} size="sm" iconEnd={<ArrowUpRight className="h-3.5 w-3.5" />}>
            Full size
          </ButtonLink>
          <Button variant="ghost" size="sm" aria-label="Close the poster" onClick={() => dialog.current?.close()} className="px-2">
            <X aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
        <img
          src={poster.src}
          {...POSTER_SIZE}
          alt={`Poster for ${title}`}
          loading="lazy"
          decoding="async"
          className="poster-dialog-image"
          style={{ backgroundImage: `url(${poster.thumb})` }}
        />
      </dialog>
    </>
  );
}
