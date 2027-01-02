import { IntentLink } from '@/components/ui/IntentLink';
import { NAV_RECEDE_SCOPE_ATTRIBUTE } from '@/components/motion/navRecede';
import { CORE_ID, ECOSYSTEM_CORE } from '@/lib/ecosystem';
import { systemById } from './actCopy';
import { CORE_ROLE, ROLL_ROLES } from './rollCallCopy';
import { STILL_NAMES, type NameSide } from './rollCallStill';

// The names over the roll call's upright still. They lie in the picture, which
// is hidden from assistive technology and from the keyboard: for those every
// one of them is in the list under the words, where the eye does not see it
// twice (rollCallStyles.ts).

// a followed name recedes the others; the picture stays lit
const RECEDE_SCOPE = { [NAV_RECEDE_SCOPE_ATTRIBUTE]: '' };
const isExternal = (href: string) => /^https?:\/\//.test(href);
const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** How a name lies to its place: two of them begin at the left margin of the page's words (1.25rem, 2rem from 768 px on). */
const SIDES: Record<NameSide, string> = {
  beside: 'translate-x-2 -translate-y-2.5',
  over: '-translate-y-full -mt-1 md:ml-3',
  under: 'mt-3 md:ml-3',
  round: '-translate-x-1/2 -translate-y-1/2 text-center',
};
const MARGIN = 'calc((var(--still) - 100vw) / 2 + 1.25rem)';
/** its ::before is what a finger needs around it */
const LETTERS = "absolute whitespace-nowrap pointer-events-auto text-copy-14 sm:text-copy-16 text-foreground before:absolute before:-inset-2 before:content-['']";
const shareOf = (share: number) => `${(100 * share).toFixed(1)}%`;

const Role = ({ children }: { children?: string }) => <span className="block text-label-13 sm:text-copy-14 text-foreground/75">{children}</span>;

export function StillNames() {
  return (
    <div {...RECEDE_SCOPE} className="still-names absolute top-0">
      {STILL_NAMES.map(({ id, x, y, side }) => {
        const inMargin = side === 'over' || side === 'under';
        const name = { className: `${LETTERS} ${SIDES[side]}`, style: { left: inMargin ? MARGIN : shareOf(x), top: shareOf(y) } };
        if (id === CORE_ID) {
          return (
            <p key={id} {...name}>
              {ECOSYSTEM_CORE.name}
              <Role>{CORE_ROLE}</Role>
            </p>
          );
        }
        const system = systemById(id);
        return (
          <IntentLink key={id} href={system.href} tabIndex={-1} {...name} {...(isExternal(system.href) ? NEW_TAB : {})}>
            {system.name}
            <Role>{ROLL_ROLES[id]}</Role>
          </IntentLink>
        );
      })}
    </div>
  );
}
