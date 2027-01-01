const inCents = (euros: number) => euros * 100;

/** Too small to be money. It is what arithmetic with fractions leaves behind. */
const DUST = 1e-6;

/**
 * Rounds the amounts of an Order so that together they are exactly what the
 * Shopper paid, in cents.
 *
 * Medusa rounds only the total, and an Invoice shows a rounded amount on each
 * line. The cents that are missing go to the lines that lost most of one.
 * Nothing when the amounts do not belong to this total.
 */
export function shareCents(
  amounts: ReadonlyArray<number>,
  total: number,
): ReadonlyArray<number> | undefined {
  const exact = amounts.map(inCents);
  const whole = exact.map((cents) => Math.floor(cents + DUST));
  const missing = Math.round(inCents(total)) - whole.reduce((sum, cents) => sum + cents, 0);
  if (missing < 0 || missing > amounts.length) {
    return undefined;
  }
  const first = exact
    .map((cents, index) => ({ index, lost: cents - (whole[index] ?? 0) }))
    .toSorted((one, other) => other.lost - one.lost)
    .slice(0, missing);
  const lucky = new Set(first.map(({ index }) => index));

  return whole.map((cents, index) => (lucky.has(index) ? cents + 1 : cents));
}

/** `1400` cents are `14.00`. */
export const writeCents = (cents: number): string =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
