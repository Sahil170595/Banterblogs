import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportsEnabled, webhookSecret } from '../serverEnv';

// The server's settings and its one secret are read in one typed place, not
// by name wherever a page happens to need them.

const SRC = path.resolve(__dirname, '..', '..');
// the build mode is not configuration: React and Next read it the same way
const RAW_ENV_READ = /process\.env\.(?!NODE_ENV\b)/;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

afterEach(() => vi.unstubAllEnvs());

describe('server settings', () => {
  it('keep the research hub on unless it is switched off', () => {
    expect(reportsEnabled()).toBe(true);
    vi.stubEnv('REPORTS_ENABLED', 'true');
    expect(reportsEnabled()).toBe(true);
    vi.stubEnv('REPORTS_ENABLED', 'false');
    expect(reportsEnabled()).toBe(false);
  });

  it('give the webhook secret only when one is set', () => {
    vi.stubEnv('WEBHOOK_SECRET_TOKEN', '');
    expect(webhookSecret()).toBeNull();
    vi.stubEnv('WEBHOOK_SECRET_TOKEN', 'a-test-value');
    expect(webhookSecret()).toBe('a-test-value');
  });

  it('are the only place the app reads its environment', () => {
    const reading = sourceFiles(SRC).filter((file) => RAW_ENV_READ.test(fs.readFileSync(file, 'utf8')));
    expect(reading.map((file) => path.relative(SRC, file).replace(/\\/g, '/'))).toEqual(['lib/serverEnv.ts']);
  });
});
