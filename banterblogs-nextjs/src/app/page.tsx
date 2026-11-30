import type { Metadata } from 'next';
import { GalacticHero } from '@/components/galactic/GalacticHero';
import { LandingClose } from '@/components/galactic/LandingClose';
import { landingJsonLd } from '@/components/galactic/landingJsonLd';
import ErrorBoundary from '@/components/ErrorBoundary';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { jsonLdMarkup } from '@/lib/jsonLd';

// Landing: the galactic center. The black hole is Chimera; the nine orbiting
// systems are the repos. Where the live scene runs, the hero is a scroll
// track: scrolling carries the camera around the hole through the nine
// systems (scrollPath.ts). The page ends in a short close into the site.

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  description:
    `Nine repositories orbiting one constitutional AI core — an interactive galactic map of the Chimera ecosystem. ` +
    `${REPORTS.DISPLAY} technical reports, ${MEASUREMENTS.DISPLAY} measurements.`,
};

export default function LandingPage() {
  return (
    <ErrorBoundary>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdMarkup(landingJsonLd()) }}
      />
      <GalacticHero />
      <LandingClose />
    </ErrorBoundary>
  );
}
