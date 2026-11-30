import { OnwardLinks, type OnwardLink } from '@/components/ui/OnwardLinks';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { ACCEPTED, PUBLIC_PREPRINTS } from '@/lib/papers';
import { STAR_SYSTEMS } from './systems';

// The landing's close, after the scroll tour (or the one-screen poster): the
// main ways into the site, closed as the interior pages close.

const HEADING_ID = 'landing-close-heading';

const counted = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const WAYS_IN: OnwardLink[] = [
  {
    href: '/reports',
    title: 'Research archive',
    blurb: `${REPORTS.DISPLAY} technical reports and ${MEASUREMENTS.DISPLAY} measurements across inference, optimization and safety.`,
  },
  {
    href: '/papers',
    title: 'Papers',
    // the count form /papers uses (workshopFraming.test.ts)
    blurb: `${ACCEPTED.length} workshop papers accepted and ${counted(PUBLIC_PREPRINTS.length, 'public preprint', 'public preprints')}.`,
  },
  {
    href: '/platform',
    title: 'Platform',
    blurb: `The ${STAR_SYSTEMS.length} repositories in this atlas and how they fit together.`,
  },
  {
    href: '/projects',
    title: 'Projects',
    blurb: 'Interactive builds, each running live and saying where its numbers come from.',
  },
  {
    href: '/work',
    title: 'Work',
    blurb: 'Experience, upstream open-source fixes and the tools shipped from this research.',
  },
];

export function LandingClose() {
  return (
    // the page's last block (no footer on the landing)
    <section aria-labelledby={HEADING_ID}>
      {/* the landing's header is transparent; this bar sticks under it and is
          its glass for as long as the section is on screen */}
      <div aria-hidden="true" className="landing-close-bar" />
      <div className="container pb-16 pt-8">
        <h2 id={HEADING_ID} className="text-heading-24 text-foreground">
          The work behind the atlas
        </h2>
        <p className="mt-2 max-w-2xl text-copy-16 text-muted-foreground">
          Every system above leads somewhere in the site. These are the main ways in.
        </p>
        <OnwardLinks label="Into the site" links={WAYS_IN} className="mt-8" />
      </div>
    </section>
  );
}
