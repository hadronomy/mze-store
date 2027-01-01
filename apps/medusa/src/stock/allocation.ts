/*
 * The arithmetic of the Online Allocation: how many pieces of a Variant the web
 * may sell, and the stock number that makes Medusa sell exactly that.
 */

/** What Odoo says about one Variant, and how much of it the web does not touch. */
export interface Count {
  /** In whole pieces. */
  readonly free: number;
  readonly keepBack: number;
}

/** What Medusa holds for one Variant. */
export interface Shelf {
  /** The Online Allocation. */
  readonly allocation: number;
  /** The pieces in Reservations: for an Order, or for a payment that is open. */
  readonly promised: number;
  /** The pieces that the web gave away and that Odoo still counts as free. */
  readonly unseen: number;
}

/** A Variant with this many pieces or fewer can be gone before Odoo says so. */
export const SCARCE = 3;

/** The Online Allocation after a Stock Reading. Odoo can count below zero. */
export const allocate = ({ free, keepBack }: Count): number => Math.max(free - keepBack, 0);

/**
 * The stock that Medusa writes. Medusa sells this number minus what is promised.
 *
 * Odoo takes the pieces of an Order out of its free stock as soon as it has the
 * Order. So only what Odoo has not seen comes off here, or a sold piece would
 * count twice.
 *
 * It never goes below what is promised. The till can sell the piece of a Shopper
 * who pays at that moment. They still get their Order, an Operator hears of the
 * Shortage, and nobody else can buy the Variant.
 */
export const stockFor = ({ allocation, promised, unseen }: Shelf): number =>
  Math.max(allocation - unseen, 0) + promised;
