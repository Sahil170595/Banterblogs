import { describe, expect, it } from 'vitest';
import { MEASUREMENTS, REPORTS } from '@/lib/constants';
import { REPORT_CATALOG } from '@/lib/reports/catalog';
import { discoverReportsUnique } from '@/lib/reports/locator';
import { readReportMeta } from '@/lib/reports/meta';
import { classifyReportSlug, reportSortRank } from '@/lib/reports/phases';
import { filmFacts, reportAddresses } from '../filmFacts';

// The archive cuts these into its plates and the furnace grows a pin for every
// thousand measurements, so a picture that disagrees with the site is a wrong
// number in public.

describe('what the film is told', () => {
  const { reports, measurements } = filmFacts();

  it('is every technical report the site serves, in the order of the manifest', () => {
    const served = discoverReportsUnique()
      .map(({ slug }) => slug)
      .filter((slug) => classifyReportSlug(slug).startsWith('phase'))
      .sort((a, b) => reportSortRank(a) - reportSortRank(b) || a.localeCompare(b));
    expect(reports).toHaveLength(REPORTS.COUNT);
    expect(reports.map(({ number, title }) => (number === '0' ? title : `TR${number}`))).toEqual(
      served.map((slug) => {
        const title = readReportMeta(slug)?.title ?? '';
        return /^TR\d+(?: V\d+)?/.exec(title)?.[0] ?? title;
      }),
    );
  });

  it('reads a plate the way its report is titled', () => {
    const plate = (number: string) => reports.filter((report) => report.number === number).map(({ title }) => title);
    expect(plate('108')).toEqual(['LLM Performance Analysis']);
    // two reports share a number; each keeps what sets it apart
    expect(plate('117')).toEqual(['Cross-Backend Inference Benchmark', 'Multi-Agent: Efficiency Anomalies']);
    expect(plate('138')[1]).toMatch(/^Study D Addendum: /);
    expect(plate('164 V3')).toHaveLength(1);
    // the pilot phase had no numbers
    expect(plate('0')).toHaveLength(3);
    for (const { title } of reports) expect(title).not.toMatch(/^(TR\d|:|\s|$)/);
  });

  it('has every plate lead to the report that is cut into it, at an address the site serves', () => {
    const addresses = reportAddresses();
    const served = new Set(discoverReportsUnique().map(({ slug }) => slug));
    expect(addresses).toHaveLength(REPORTS.COUNT);
    expect(new Set(addresses).size).toBe(REPORTS.COUNT);
    addresses.forEach((address, index) => {
      const slug = address.replace(/^\/reports\//, '');
      expect(served, address).toContain(slug);
      const { number, title } = reports[index];
      const name = REPORT_CATALOG[slug].title;
      // the number a title starts with is the plate's, and what is left of it is the plate's too
      expect(/^TR(\d+(?: V\d+)?)/.exec(name)?.[1] ?? '0', address).toBe(number);
      expect(name.endsWith(title), `${address}: ${name} / ${title}`).toBe(true);
    });
  });

  it('counts the measurements the site states', () => {
    expect(measurements).toBe(MEASUREMENTS.COUNT);
    expect(MEASUREMENTS.DISPLAY).toBe(`${measurements.toLocaleString('en-US')}+`);
  });
});

describe('the measurement count', () => {
  it('is one number, shown two ways, and never rounded up', () => {
    expect(MEASUREMENTS.DISPLAY).toBe('1,463,000+');
    expect(MEASUREMENTS.SHORT).toBe('1.46M+');
    expect(Number.parseFloat(MEASUREMENTS.SHORT) * 1e6).toBeLessThanOrEqual(MEASUREMENTS.COUNT);
  });
});
