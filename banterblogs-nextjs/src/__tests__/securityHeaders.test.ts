import { afterEach, describe, expect, it, vi } from 'vitest';

// Every response carries the headers that keep the site out of frames, pin
// content types, and limit where scripts, frames and form posts may go. The
// live site sent only HSTS, which Vercel adds by itself.

const ALL_ROUTES = '/(.*)';

async function headersFor(env: Record<string, string> = {}) {
  vi.resetModules();
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  const { default: nextConfig } = await import('../../next.config');
  const rules = (await nextConfig.headers?.()) ?? [];
  const rule = rules.find(({ source }) => source === ALL_ROUTES);
  return Object.fromEntries((rule?.headers ?? []).map(({ key, value }) => [key.toLowerCase(), value]));
}

const directives = (policy: string) =>
  Object.fromEntries(
    policy
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...sources]) => [name, sources]),
  );

afterEach(() => vi.unstubAllEnvs());

describe('security headers', () => {
  it('are set on every route', async () => {
    const headers = await headersFor({ NODE_ENV: 'production' });
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(headers['strict-transport-security']).toMatch(/max-age=\d{8,}; includeSubDomains/);
    for (const feature of ['camera', 'microphone', 'geolocation', 'payment', 'usb']) {
      expect(headers['permissions-policy'], feature).toContain(`${feature}=()`);
    }
  });

  it('limit the page to its own origin', async () => {
    const policy = directives((await headersFor({ NODE_ENV: 'production' }))['content-security-policy']);
    expect(policy['default-src']).toEqual(["'self'"]);
    expect(policy['object-src']).toEqual(["'none'"]);
    expect(policy['base-uri']).toEqual(["'self'"]);
    expect(policy['form-action']).toEqual(["'self'"]);
    expect(policy['frame-ancestors']).toEqual(["'none'"]);
    // Next's inline bootstrap and the pre-paint scripts; no eval, no other origin
    expect(policy['script-src']).toEqual(["'self'", "'unsafe-inline'"]);
    expect(policy['connect-src']).toEqual(["'self'"]);
    // the landing's film models its machines in workers
    expect(policy['worker-src']).toEqual(["'self'", 'blob:']);
    // the grain tile and the demos' exports
    expect(policy['img-src']).toEqual(["'self'", 'data:', 'blob:']);
    expect(Object.values(policy).flat().filter((source) => /^https?:|^wss?:|\*/.test(source))).toEqual([]);
  });

  it('let the dev server evaluate and hot-reload, only in development', async () => {
    const policy = directives((await headersFor({ NODE_ENV: 'development' }))['content-security-policy']);
    expect(policy['script-src']).toContain("'unsafe-eval'");
    // the analytics debug builds, which only development loads
    expect(policy['script-src']).toContain('https://va.vercel-scripts.com');
    expect(policy['connect-src']).toContain('ws:');
  });

  it('let a Vercel preview load its toolbar, and production not', async () => {
    const preview = directives((await headersFor({ NODE_ENV: 'production', VERCEL_ENV: 'preview' }))['content-security-policy']);
    expect(preview['script-src']).toContain('https://vercel.live');
    expect(preview['frame-src']).toContain('https://vercel.live');
    const production = directives((await headersFor({ NODE_ENV: 'production', VERCEL_ENV: 'production' }))['content-security-policy']);
    expect(Object.values(production).flat()).not.toContain('https://vercel.live');
  });

  it('keep the landing art cached for good', async () => {
    vi.resetModules();
    const { default: nextConfig } = await import('../../next.config');
    const rules = (await nextConfig.headers?.()) ?? [];
    expect(rules.find(({ source }) => source === '/landing/film/:file')?.headers).toContainEqual({
      key: 'Cache-Control',
      value: 'public, max-age=31536000, immutable',
    });
  });
});
