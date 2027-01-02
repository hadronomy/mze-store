import { Array, Option, Schema } from "effect";
import type { AnyCarrier } from "./carrier";

/** A carrier, and the number that it found in a text. */
export interface Recognised<Id extends string> {
  readonly carrier: Id;
  readonly number: string;
}

/**
 * The carriers that a shop knows, in the order in which people read them.
 *
 * @example
 * ```ts
 * const Known = Carriers.make(CorreosExpress, Correos);
 *
 * Known.recognise("https://s.correosexpress.com/c?n=3230000082990801");
 * // [{ carrier: "correos-express", number: "3230000082990801" }]
 * ```
 */
export const make = <const List extends Array.NonEmptyReadonlyArray<AnyCarrier>>(...list: List) => {
  type Id = List[number]["id"];

  const byId = new Map<string, List[number]>(list.map((carrier) => [carrier.id, carrier]));

  return {
    list,
    /** The names of these carriers, and no other text. */
    Id: Schema.Literals(list.map(({ id }): Id => id)),
    find: (id: string): Option.Option<List[number]> => Option.fromNullishOr(byId.get(id)),
    /**
     * Who can have written this text. A link has one answer. A number alone can have more,
     * because some companies count in the same way.
     */
    recognise: (text: string): ReadonlyArray<Recognised<Id>> =>
      Array.getSomes(
        list.map(({ id, read }) => Option.map(read(text), (number) => ({ carrier: id, number }))),
      ),
  };
};
