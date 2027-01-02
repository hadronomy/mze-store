import { Array, Option, Result, Schema } from "effect";
import type { Record } from "effect";
import type { AnyCarrier } from "./carrier";
import type { OnBox } from "./format";

/** A carrier, and the number that it found in a text. */
export interface Found<Id extends string> extends OnBox {
  readonly carrier: Id;
  readonly number: string;
}

/** How many Parcels the shop sent with each carrier. */
export type Used<Id extends string> = Partial<Record.ReadonlyRecord<Id, number>>;

/**
 * Who wrote a text. `found` has every carrier that can have written it, and the likely one is first.
 *
 * - `Sure`: the first one. It wrote it, or it is the one that the shop uses for such numbers.
 * - `Almost`: `carrier` wrote it, and one digit is wrong.
 * - `Open`: nothing says who of them it is.
 * - `Unknown`: nobody that the shop knows.
 */
export type Reading<Id extends string> =
  | {
      readonly _tag: "Sure";
      readonly because: "number" | "habit";
      readonly found: Array.NonEmptyReadonlyArray<Found<Id>>;
    }
  | {
      readonly _tag: "Almost";
      readonly carrier: Id;
      readonly found: ReadonlyArray<Found<Id>>;
    }
  | { readonly _tag: "Open"; readonly found: Array.NonEmptyReadonlyArray<Found<Id>> }
  | { readonly _tag: "Unknown"; readonly found: readonly [] };

/** The part of the proof that one carrier needs, so that nobody has to ask. */
const ENOUGH = 0.9;

/**
 * The carriers that a shop knows, in the order in which people read them.
 *
 * @example
 * ```ts
 * const Known = Carriers.make(CorreosExpress, Gls);
 *
 * Known.recognise("61771040949189");
 * // { _tag: "Sure", because: "number", found: [{ carrier: "gls", number: "61771040949189" }] }
 * ```
 */
export const make = <const List extends Array.NonEmptyReadonlyArray<AnyCarrier>>(...list: List) => {
  type Id = List[number]["id"];

  const byId = new Map<string, List[number]>(list.map((carrier) => [carrier.id, carrier]));

  /**
   * Bayes' rule. A carrier is as likely as the Parcels that it has brought, and a number of it is as
   * likely as its format is small. When no format is known, only the first part is left.
   */
  const recognise = (text: string, used: Used<Id> = {}): Reading<Id> => {
    const [fits, misses] = Array.separate(
      list.map(({ id, read }: AnyCarrier & { readonly id: Id }) =>
        Result.mapBoth(read(text), {
          onFailure: (why) => ({ carrier: id, why }),
          onSuccess: ({ size, ...seen }) => ({
            found: { carrier: id, ...seen },
            size,
            brought: (used[id] ?? 0) + 1,
          }),
        }),
      ),
    );
    const isProof = fits.some(({ size }) => Number.isFinite(size));
    const likely = fits
      .map(({ found, size, brought }) => ({ found, weight: isProof ? brought / size : brought }))
      .toSorted((one, other) => other.weight - one.weight);
    const found = likely.map((each) => each.found);
    const almost = misses.find(({ why }) => why === "check");
    if (almost && !isProof) {
      return { _tag: "Almost", carrier: almost.carrier, found };
    }
    if (!Array.isReadonlyArrayNonEmpty(likely) || !Array.isReadonlyArrayNonEmpty(found)) {
      return { _tag: "Unknown", found: [] };
    }
    // Without a format, it can also be a carrier that the shop does not know.
    const all = likely.reduce((sum, { weight }) => sum + weight, isProof ? 0 : 1);

    return likely[0].weight / all >= ENOUGH
      ? { _tag: "Sure", because: isProof ? "number" : "habit", found }
      : { _tag: "Open", found };
  };

  return {
    list,
    /** The names of these carriers, and no other text. */
    Id: Schema.Literals(list.map(({ id }): Id => id)),
    find: (id: string): Option.Option<List[number]> => Option.fromNullishOr(byId.get(id)),
    recognise,
  };
};
