import { Option, Schema } from "effect";
import * as Page from "./page";

/** A Spanish postal code. Some carriers ask for it beside the number. */
export const PostalCode = Schema.String.check(Schema.isPattern(/^\d{5}$/u)).pipe(
  Schema.brand("PostalCode"),
);
export type PostalCode = typeof PostalCode.Type;

/** What a Parcel knows, as plain text, before the carrier has checked it. */
export interface Tracked {
  readonly number: string;
  readonly postalCode: string;
}

/** What every carrier can do with a text, whoever the carrier is. */
export interface AnyCarrier {
  readonly id: string;
  readonly title: string;
  /** The number in a text that a person pasted or scanned: the number alone, or the link of its page. */
  readonly read: (text: string) => Option.Option<string>;
  /** The link of the page of a Parcel. None when the number is not one of this carrier. */
  readonly link: (tracked: Tracked) => Option.Option<string>;
}

/** One company that brings Parcels. It is only data, so the admin panel can read it too. */
export interface Carrier<
  out Id extends string,
  Number extends Page.Part,
  PageOf extends Schema.Top,
> extends AnyCarrier {
  readonly id: Id;
  readonly number: Number;
  /** The link of a Parcel and what it says, in both directions. */
  readonly page: PageOf;
}

interface Options<Number, Text> {
  /** The name that the company uses for itself. */
  readonly title: string;
  /** The shape of its numbers. Be generous when the company does not publish it. */
  readonly number: Number;
  readonly page: Text;
}

const numberIn = Schema.decodeUnknownOption(Schema.Struct({ number: Schema.String }));

/** A label prints `3230 0000 8299 0801`, and a hand scanner can send small letters. */
const tidy = (text: string): string => text.replaceAll(/[\s-]/gu, "").toUpperCase();

/**
 * Declares a carrier. The names in `page` are checked by the compiler: `:number` has to be there,
 * and the only other one that a Parcel knows is `:postalCode`.
 *
 * @example
 * ```ts
 * const Gls = Carrier.make("gls", {
 *   title: "GLS",
 *   number: Schema.String.check(Schema.isPattern(/^\d{14}$/)).pipe(Schema.brand("Gls.Number")),
 *   page: "https://mygls.gls-spain.es/e/:number/:postalCode/es",
 * });
 *
 * Gls.link({ number: "61771000000123", postalCode: "35500" });
 * ```
 */
export const make = <const Id extends string, Number extends Page.Part, const Text extends string>(
  id: Id,
  {
    title,
    number,
    page: text,
  }: Options<Number, Page.Address<Text, "number" | "postalCode"> & Text>,
) => {
  const page = Page.make(text, { number, postalCode: PostalCode });
  const fromLink = Schema.decodeUnknownOption(page);
  const fromNumber = Schema.decodeUnknownOption(number);
  const toLink = Schema.encodeUnknownOption(page);

  return {
    id,
    title,
    number,
    page,
    read: (given) =>
      Option.orElse(
        Option.map(Option.flatMap(fromLink(given.trim()), numberIn), (found) => found.number),
        () => fromNumber(tidy(given)),
      ),
    link: (tracked) => toLink(tracked),
  } satisfies Carrier<Id, Number, typeof page>;
};
