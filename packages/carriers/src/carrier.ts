import { Option, Result, Schema } from "effect";
import * as Page from "./page";
import { PostalCode } from "./postal-code";
import * as Format from "./format";

/** What a Parcel knows, as plain text, before the carrier has checked it. */
export interface Tracked {
  readonly number: string;
  readonly postalCode: string;
}

/** What every carrier can do with a text, whoever the carrier is. */
export interface AnyCarrier {
  readonly id: string;
  readonly title: string;
  /**
   * The number in a text that a person pasted or scanned: the number alone, the barcode of a box, or
   * the link of the page.
   */
  readonly read: (text: string) => Result.Result<Format.Seen, Format.Miss>;
  /** The link of the page of a Parcel. None when the number is not one of this carrier. */
  readonly link: (tracked: Tracked) => Option.Option<string>;
}

/** One company that brings Parcels. It is only data, so the admin panel can read it too. */
export interface Carrier<out Id extends string, PageOf extends Schema.Top> extends AnyCarrier {
  readonly id: Id;
  /** The link of a Parcel and what it says, in both directions. */
  readonly page: PageOf;
}

interface Options<Text> {
  /** The name that the company uses for itself. */
  readonly title: string;
  /** The Parcel Number, as the page of the company takes it. */
  readonly number: Format.Format;
  /** What else the company prints on the box for the same Parcel. */
  readonly also?: ReadonlyArray<Format.Format>;
  readonly page: Text;
}

const numberIn = Schema.decodeUnknownOption(Schema.Struct({ number: Schema.String }));

/** A label prints `3230 0000 8299 0800`, and a hand scanner can send small letters. */
const tidy = (text: string): string => text.replaceAll(/[\s-]/gu, "").toUpperCase();

/**
 * Declares a carrier. The names in `page` are checked by the compiler: `:number` has to be there,
 * and the only other one that a Parcel knows is `:postalCode`.
 *
 * @example
 * ```ts
 * const Gls = Carrier.make("gls", {
 *   title: "GLS",
 *   number: Format.make({ country: Format.oneOf("61"), serial: Format.digits(12) }),
 *   page: "https://mygls.gls-spain.es/e/:number/:postalCode/es",
 * });
 *
 * Gls.link({ number: "61771000000123", postalCode: "35500" });
 * ```
 */
export const make = <const Id extends string, const Text extends string>(
  id: Id,
  {
    title,
    number: format,
    also = [],
    page: text,
  }: Options<Page.Address<Text, "number" | "postalCode"> & Text>,
) => {
  const number = Schema.String.check(
    Schema.makeFilter((given) => Result.isSuccess(format.read(given)) || `a number of ${title}`),
  ).pipe(Schema.brand("ParcelNumber"));
  const page = Page.make(text, { number, postalCode: PostalCode });
  const fromLink = Schema.decodeUnknownOption(page);
  const onSticker = Format.union(format, ...also);
  const toLink = Schema.encodeUnknownOption(page);

  return {
    id,
    title,
    page,
    read: (given) =>
      Option.match(Option.flatMap(fromLink(given.trim()), numberIn), {
        onNone: () => onSticker.read(tidy(given)),
        // Nobody else has this page, so the link alone is the proof.
        onSome: (found) => Result.succeed({ number: found.number, size: 1 }),
      }),
    link: (tracked) => toLink(tracked),
  } satisfies Carrier<Id, typeof page>;
};
