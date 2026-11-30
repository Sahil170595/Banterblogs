import { z } from 'zod';

// The server's environment, read and typed here and nowhere else. Read per
// call, not at import: a build prerenders with whatever the environment holds
// then, and the webhook reads its secret at request time.
const schema = z.object({
  REPORTS_ENABLED: z.string().optional(),
  WEBHOOK_SECRET_TOKEN: z.string().optional(),
});

const read = () =>
  schema.parse({
    REPORTS_ENABLED: process.env.REPORTS_ENABLED,
    WEBHOOK_SECRET_TOKEN: process.env.WEBHOOK_SECRET_TOKEN,
  });

const SWITCHED_OFF = 'false';

/** The research hub is on unless REPORTS_ENABLED is "false". */
export const reportsEnabled = (): boolean => read().REPORTS_ENABLED !== SWITCHED_OFF;

/** The bearer token /api/webhook accepts, or null when none is configured. */
export const webhookSecret = (): string | null => read().WEBHOOK_SECRET_TOKEN || null;
