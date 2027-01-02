import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { ECOSYSTEM_CORE, ECOSYSTEM_SYSTEMS } from '@/lib/ecosystem';
import { CORE_LINK } from './actCopy';

// schema.org payload for the landing page, the machine-readable twin of the
// film. Everything derives from lib/ecosystem.ts, so the page and its
// metadata cannot drift apart. Sibling of reports/[id]/schema.org.json.ts.

const SITE = 'https://chimeraforge.vercel.app';

function absolute(href: string): string {
  return href.startsWith('/') ? `${SITE}${href}` : href;
}

export const LANDING_TITLE = 'Chimeraforge: nine systems, one constitutional core';
export const LANDING_DESCRIPTION =
  `Nine repositories around one constitutional AI core, the Chimera ecosystem. ` +
  `${REPORTS.DISPLAY} technical reports, ${MEASUREMENTS.DISPLAY} measurements.`;

export function landingJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: LANDING_TITLE,
    description: LANDING_DESCRIPTION,
    url: `${SITE}/`,
    mainEntityOfPage: `${SITE}/`,
    author: {
      '@type': 'Person',
      name: 'Sahil Kadadekar',
      url: `${SITE}/about`,
    },
    publisher: {
      '@type': 'Organization',
      name: 'Chimeraforge',
      url: SITE,
    },
    about: {
      '@type': 'Thing',
      name: ECOSYSTEM_CORE.name,
      description: ECOSYSTEM_CORE.blurb,
      url: absolute(CORE_LINK.href),
    },
    mainEntity: {
      '@type': 'ItemList',
      name: 'Systems around the Chimera core',
      numberOfItems: ECOSYSTEM_SYSTEMS.length,
      itemListElement: ECOSYSTEM_SYSTEMS.map((system, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item: {
          '@type': 'SoftwareSourceCode',
          name: system.name,
          description: system.blurb,
          url: absolute(system.href),
        },
      })),
    },
  };
}
