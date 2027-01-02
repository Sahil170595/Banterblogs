import type { Metadata } from 'next';
import ErrorBoundary from '@/components/ErrorBoundary';
import { LandingFilm } from '@/components/landing/LandingFilm';
import { LANDING_DESCRIPTION, LANDING_TITLE, landingJsonLd } from '@/components/landing/landingJsonLd';
import { jsonLdMarkup } from '@/lib/jsonLd';

// Landing: one shot in twelve acts, past the nine repositories to the core
// they were built around. The page is twelve server-rendered sections on
// stills; where the device can carry it the film plays over them.

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  // whole: the layout's template would add the site's name again. The card comes with its size and alt text from its file.
  title: { absolute: LANDING_TITLE },
  description: LANDING_DESCRIPTION,
  openGraph: {
    title: LANDING_TITLE,
    description: LANDING_DESCRIPTION,
    url: 'https://chimeraforge.vercel.app',
    siteName: 'Chimeraforge',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: LANDING_TITLE,
    description: LANDING_DESCRIPTION,
    creator: '@sahilkadadekar',
  },
};

export default function LandingPage() {
  return (
    <ErrorBoundary>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdMarkup(landingJsonLd()) }}
      />
      <LandingFilm />
    </ErrorBoundary>
  );
}
