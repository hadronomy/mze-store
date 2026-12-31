const MINUTES = 5;

export const CHECK_EVERY_MS = MINUTES * 60 * 1000;
export const CHECK_SCHEDULE = `*/${MINUTES} * * * *`;

/** The schedule follows the clock and not the start of Medusa. */
export const nextCheckAfter = (now: Date): Date =>
  new Date((Math.floor(now.getTime() / CHECK_EVERY_MS) + 1) * CHECK_EVERY_MS);
