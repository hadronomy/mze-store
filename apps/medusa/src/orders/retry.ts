import type { Sync } from "~/modules/odoo/service";

/** The wait after the first failure. Each further one waits that much longer, up to five times. */
const RETRY_MS = 60 * 1000;
const LONGEST_RETRY = 5;

/** What a Sync Record says after a try that did not work. */
export const tryLater = ({ tries }: Pick<Sync, "tries">, reason: string) => ({
  reason,
  tries: tries + 1,
  next_try_at: new Date(Date.now() + RETRY_MS * Math.min(tries + 1, LONGEST_RETRY)),
});
