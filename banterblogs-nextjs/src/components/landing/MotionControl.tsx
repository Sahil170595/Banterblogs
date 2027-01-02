'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Pause, Play } from 'lucide-react';
import { NAV_RECEDE_ATTRIBUTE } from '@/components/motion/navRecede';
import { landingMotion, restoreMotionPaused, setMotionPaused, subscribeMoving, subscribePaused } from './landingMotion';
import { onNavigationAway } from './navigationAway';

const never = () => false;

/**
 * WCAG 2.2.2: the film's ambient time and the clips run on their own, so the
 * page has a stop control for as long as one of them does. Scroll still moves
 * the camera while it is paused.
 */
export function MotionControl() {
  const paused = useSyncExternalStore(subscribePaused, () => landingMotion.paused, never);
  const moving = useSyncExternalStore(subscribeMoving, () => landingMotion.moving, never);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(restoreMotionPaused, []);
  // recedes with the copy when a followed link leaves the page
  useEffect(() => onNavigationAway((leaving) => void button.current?.toggleAttribute(NAV_RECEDE_ATTRIBUTE, leaving)), []);

  if (!moving) return null;
  const label = paused ? 'Resume motion' : 'Pause motion';
  const Icon = paused ? Play : Pause;
  return (
    <button
      ref={button}
      type="button"
      onClick={() => setMotionPaused(!paused)}
      aria-label={label}
      title={label}
      data-motion={paused ? 'paused' : 'running'}
      className="motion-control inline-flex items-center justify-center rounded-full border border-foreground/15 bg-background/70 text-foreground/80 transition-colors duration-fast ease-standard hover:border-foreground/30 hover:text-primary"
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}
