'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { NAV_RECEDE_ATTRIBUTE } from '@/components/motion/navRecede';
import type { ActId } from './acts';
import { currentAct } from './filmPath';
import { onNavigationAway } from './navigationAway';

interface ActRailProps {
  /** the acts by name, in film order */
  items: readonly { id: ActId; name: string }[];
}

const opening = () => 0;

/**
 * The film's twelve acts by name, for jumping: real anchors, so the browser
 * scrolls, and the act on screen is marked. Ticks until it is hovered or
 * focused, then names. Desktop only (actRailStyles.ts).
 */
export function ActRail({ items }: ActRailProps) {
  // twelve changes over the whole page, so a render each is fine
  const current = useSyncExternalStore(currentAct.subscribe, () => currentAct.value, opening);
  const rail = useRef<HTMLElement>(null);
  useEffect(() => onNavigationAway((leaving) => void rail.current?.toggleAttribute(NAV_RECEDE_ATTRIBUTE, leaving)), []);

  return (
    <nav ref={rail} aria-label="Acts" className="act-rail">
      <ul>
        {items.map(({ id, name }, index) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={index === current ? 'true' : undefined}
              className="group flex h-6 items-center justify-end pl-2 text-label-13 text-foreground/90 hover:text-foreground focus-visible:text-foreground aria-[current]:text-foreground"
            >
              <span className="act-rail-name">{name}</span>
              <span aria-hidden="true" className="act-rail-tick h-0.5 w-6 rounded-full bg-foreground/75 group-aria-[current]:bg-primary" />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
