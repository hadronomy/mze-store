import lockupSvg from "#brand/lockup.svg";

/** The whole logo as an SVG, 192.44 wide and 264.96 high. */
export const lockup: string = lockupSvg;

/**
 * The colours of an Invoice. It is a document on white paper, so the grounds of
 * the Storefront do not reach it, and neither do the inks that are warm to match
 * them. Each one that carries text has a contrast of 4.5 or more on white.
 */
export const invoiceColor = {
  ink: "#16181A",
  muted: "#69717A",
  line: "#DFE2E4",
  /** The green of the logo, one shade darker. Only the total wears it. */
  total: "#3E8545",
} as const;
