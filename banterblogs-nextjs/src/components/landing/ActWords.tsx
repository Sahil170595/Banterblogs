import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { IntentLink } from '@/components/ui/IntentLink';
import { cn } from '@/lib/cn';
import { ECOSYSTEM_CORE, ECOSYSTEM_SYSTEMS, type SystemId } from '@/lib/ecosystem';
import {
  ARCHIVE_HEADING,
  CORE_LEDE,
  CORE_LINK,
  FIVE_GATES,
  GATEWAY_HEADING,
  HEADLINE,
  HEADLINE_SUB,
  NAME_LINE,
  PICK_LINE,
  TRUTH_LINES,
  WAYS_IN,
  captionBlurb,
  splitBlurb,
  systemById,
} from './actCopy';
import { CORE_ROLE, GATEWAY_PHRASES, ROLL_ROLES } from './rollCallCopy';
import { isNamedInStill } from './rollCallStill';

// The words of each act. The type is the site's own roles; the picture is
// behind them, so nothing here has a box of its own.

const isExternal = (href: string) => /^https?:\/\//.test(href);
const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' } as const;
const HEADING = 'text-display-72 text-foreground';

interface ActLinkProps {
  href: string;
  children: string;
  /** ember for the act's one call to action, plain beside it */
  tone?: 'ember' | 'plain';
  /** also fetched once the page has painted: the main call to action */
  warm?: boolean;
}

/** An act's way out: at least 44px tall, ruled, with an arrow that says where it opens. */
function ActLink({ href, children, tone = 'ember', warm }: ActLinkProps) {
  const external = isExternal(href);
  const Arrow = external ? ArrowUpRight : ArrowRight;
  return (
    <IntentLink
      href={href}
      warm={warm}
      className={cn(
        // the padding keeps the rule under a label that larger type wraps
        'act-link inline-flex min-h-11 items-center gap-2 py-2 text-copy-16 font-medium transition-colors duration-fast ease-standard',
        tone === 'ember' ? 'text-primary hover:text-foreground' : 'text-foreground/90 hover:text-primary',
      )}
      {...(external ? NEW_TAB : {})}
    >
      {children}
      <Arrow className="h-4 w-4 shrink-0" aria-hidden="true" />
    </IntentLink>
  );
}

/** What the model on screen counts or shows, set off from the blurb by a short ember rule. */
function TruthLine({ children }: { children: string }) {
  return (
    <p className="mt-4 flex max-w-md items-baseline gap-3 text-copy-14 text-foreground/90 before:h-px before:w-8 before:shrink-0 before:-translate-y-1 before:bg-primary">
      {children}
    </p>
  );
}

/** The planner's gates as it runs them: five cells in a row, the optional one marked. */
function FiveGates() {
  return (
    <ol aria-label="The five gates, in order" className="mt-5 flex max-w-xl flex-wrap gap-x-4 gap-y-2 text-copy-14 sm:gap-x-5 text-foreground/90">
      {FIVE_GATES.map(({ label, optIn }) => (
        <li key={label} className="border-t border-primary pt-1.5">
          {label}
          {optIn && <span className="text-muted-foreground"> (opt-in)</span>}
        </li>
      ))}
    </ol>
  );
}

function Blurb({ children, className }: { children: string; className?: string }) {
  const { role, separator, detail } = splitBlurb(children);
  return (
    <p className={cn('max-w-md text-copy-18', className)}>
      <span className="text-foreground">{role}</span>
      <span className="sr-only">{separator}</span>
      <span className="block text-copy-16 text-foreground/75">{detail}</span>
    </p>
  );
}

export function OpenWords({ headingId }: { headingId: string }) {
  const [systems, core] = HEADLINE;
  return (
    <>
      {/* on a phone the name has a line of its own */}
      <p className="mb-4 text-copy-16 text-foreground/90 md:mb-5 md:text-copy-18">
        <span className="block text-foreground sm:inline">{NAME_LINE.name}</span> {NAME_LINE.line}
      </p>
      <h1 className="text-display-96 text-foreground" id={headingId}>
        <span className="block">{systems}</span>{' '}
        <span className="block text-foreground/65">{core}</span>
      </h1>
      <p className="mt-6 text-copy-18 text-foreground/80">{HEADLINE_SUB}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-7">
        <ActLink href="/reports" warm>
          Research archive
        </ActLink>
        <ActLink href="/papers" tone="plain">
          Papers
        </ActLink>
      </div>
    </>
  );
}

export function SystemWords({ system: id, headingId }: { system: SystemId; headingId: string }) {
  const system = systemById(id);
  const truth = TRUTH_LINES[id];
  return (
    <>
      {/* the longest name goes on two lines: on one it would run on to its machine */}
      <h2 id={headingId} className={cn(HEADING, 'max-w-[8em] text-balance')}>
        {system.name}
      </h2>
      <Blurb className="mt-5">{captionBlurb(id)}</Blurb>
      {truth && <TruthLine>{truth}</TruthLine>}
      {id === 'chimeraforge' && <FiveGates />}
      <div className="mt-3">
        <ActLink href={system.href}>{system.ctaLabel}</ActLink>
      </div>
    </>
  );
}

export function CoreWords({ headingId }: { headingId: string }) {
  return (
    <>
      <h2 id={headingId} className={HEADING}>
        {ECOSYSTEM_CORE.name}
      </h2>
      <p className="mx-auto mt-4 max-w-[19rem] text-copy-16 text-foreground/80 md:max-w-md">{CORE_LEDE}</p>
      <div className="mt-2">
        <ActLink href={CORE_LINK.href}>{CORE_LINK.label}</ActLink>
      </div>
    </>
  );
}

/**
 * The roll call. Over the still it is a list of the nine, less those that an
 * upright one names itself (StillNames.tsx); when the film is live each name
 * stands beside its own machine, and the sentence is told as the film draws
 * its calls (filmRollCall.ts, rollCallStyles.ts).
 */
export function GatewayWords({ headingId }: { headingId: string }) {
  return (
    <div className="roll-call-words flex flex-col gap-x-12 gap-y-6 lg:flex-row-reverse lg:items-end lg:justify-between">
      <div data-roll-heading="" className="roll-call-heading max-w-md shrink-0">
        <h2 id={headingId} className={HEADING}>
          {GATEWAY_HEADING}
        </h2>
        <p className="roll-call-told mt-5 text-copy-16 text-foreground">
          {GATEWAY_PHRASES.map((phrase) => (
            <span key={phrase} data-told="false">
              {phrase}
            </span>
          ))}
        </p>
      </div>
      <ul aria-label="The nine systems" className="roll-call grid flex-1 grid-cols-2 gap-x-4 sm:grid-cols-3 sm:gap-x-6 xl:max-w-2xl">
        {ECOSYSTEM_SYSTEMS.map(({ id, name, href, ctaLabel }) => (
          <li key={id} data-roll={id} data-in-still={isNamedInStill(id) ? '' : undefined} className="border-t border-foreground/20">
            <IntentLink
              href={href}
              // a name alone does not say that it leads off the site
              title={ctaLabel}
              className="flex min-h-11 items-center text-copy-14 sm:whitespace-nowrap xl:text-copy-16 text-foreground transition-colors duration-fast ease-standard hover:text-primary"
              {...(isExternal(href) ? NEW_TAB : {})}
            >
              {name}
              {/* its machine, while that is pointed at */}
              <span aria-hidden="true" data-hit="" className="roll-hit" />
            </IntentLink>
            {ROLL_ROLES[id] && (
              <span aria-hidden="true" data-role="" className="roll-role hidden text-copy-14 text-foreground/70">
                {ROLL_ROLES[id]}
              </span>
            )}
          </li>
        ))}
      </ul>
      <p aria-hidden="true" data-roll-core="" className="roll-call-core hidden text-copy-16 text-foreground">
        {ECOSYSTEM_CORE.name}
        <span className="block text-copy-14 text-foreground/70">{CORE_ROLE}</span>
      </p>
    </div>
  );
}

export function ArchiveWords({ system: id, headingId }: { system: SystemId; headingId: string }) {
  const { href: source, ctaLabel } = systemById(id);
  const [main, ...others] = WAYS_IN;
  return (
    <div className="act-archive">
      {/* two lines at every width: the thought, then where it went */}
      <h2 id={headingId} className={cn(HEADING, 'max-w-[9.5em]')}>
        {ARCHIVE_HEADING}
      </h2>
      <p className="mt-5 text-copy-18 text-foreground/80">
        {TRUTH_LINES[id]}{' '}
        <span className="pick-line text-foreground" aria-hidden="true">
          {PICK_LINE}
        </span>
      </p>
      <div className="act-ways">
        <nav aria-label="Into the site">
          <ButtonLink href={main.href} variant="primary" className="min-h-12 px-6 text-copy-16" iconEnd={<ArrowRight className="h-4 w-4" />}>
            {main.title}
          </ButtonLink>
          <p className="sr-only">{main.blurb}</p>
          <ul className="mt-3 flex flex-wrap gap-x-5 sm:gap-x-7">
            {others.map(({ href, title, blurb }) => (
              <li key={href}>
                <IntentLink
                  href={href}
                  className="inline-flex min-h-11 items-center text-copy-16 text-foreground/80 transition-colors duration-fast ease-standard hover:text-primary"
                >
                  {title}
                </IntentLink>
                <p className="sr-only">{blurb}</p>
              </li>
            ))}
          </ul>
        </nav>
        <IntentLink
          href={source}
          className="inline-flex min-h-11 items-center gap-1.5 text-copy-14 text-foreground/60 transition-colors duration-fast ease-standard hover:text-primary"
          {...NEW_TAB}
        >
          {ctaLabel}
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </IntentLink>
      </div>
    </div>
  );
}
