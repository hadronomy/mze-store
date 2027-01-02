import { Context, Effect, Layer, Option, Result, Schema } from "effect";
import * as Account from "./account";
import { Refused } from "./connection";
import type { Connection, Does } from "./connection";
import type { Labels } from "./labels";
import * as Page from "./page";
import { PostalCode } from "./postal-code";
import * as Format from "./format";

/** What a Parcel knows, as plain text, before the carrier has checked it. */
export interface Tracked {
  readonly number: string;
  readonly postalCode: string;
}

/** One way in which a company brings a Parcel, with the code and the name that it uses for it. */
export interface Service {
  readonly code: string;
  readonly title: string;
  /** The most that it takes, when the company publishes it. */
  readonly upTo?: {
    readonly boxes: number;
    /** The weight of each box. */
    readonly grams: number;
  };
}

/** The code that talks to one company. It comes as a Layer, so the admin panel never loads it. */
export interface Provider<out Id extends string> {
  readonly "~provider": Id;
}

/** What every carrier can do, whoever the carrier is. `Needs` is the Layer that it talks with. */
export interface AnyCarrier<out Needs = unknown> {
  readonly id: string;
  readonly title: string;
  /** What the company gives to the shop, and who in the company gives it. */
  readonly account: Account.Fields;
  readonly from: string;
  /** The services that a contract can have. */
  readonly services: ReadonlyArray<Service>;
  /** What the shop can do with a label. Nothing when a person makes it on the page of the company. */
  readonly labels: Labels | undefined;
  /** The company, with the texts of an account. It asks nothing yet, and refuses only an empty field. */
  readonly connect: (given: Account.Given) => Effect.Effect<Connection, Refused, Needs>;
  /**
   * The number in a text that a person pasted or scanned: the number alone, the barcode of a box, or
   * the link of the page.
   */
  readonly read: (text: string) => Result.Result<Format.Seen, Format.Miss>;
  /** The link of the page of a Parcel. None when the number is not one of this carrier. */
  readonly link: (tracked: Tracked) => Option.Option<string>;
}

/** One company that brings Parcels. It is only data, so the admin panel can read it too. */
export interface Carrier<
  Id extends string,
  Fields extends Account.Fields,
  PageOf extends Schema.Top,
  Can extends Labels | undefined,
> extends AnyCarrier<Provider<Id>> {
  readonly id: Id;
  readonly account: Fields;
  readonly labels: Can;
  readonly connect: (given: Account.Given) => Effect.Effect<Does<Can>, Refused, Provider<Id>>;
  /** Gives the code that talks to the company. */
  readonly toLayer: <Needs>(
    connect: Effect.Effect<Connect<Fields, Can>, never, Needs>,
  ) => Layer.Layer<Provider<Id>, never, Needs>;
  /** The link of a Parcel and what it says, in both directions. */
  readonly page: PageOf;
}

type Connect<Fields extends Account.Fields, Can extends Labels | undefined> = (
  account: Account.Type<Fields>,
) => Does<Can>;

interface Options<Text, Fields, Can> {
  /** The name that the company uses for itself. */
  readonly title: string;
  /** The Parcel Number, as the page of the company takes it. */
  readonly number: Format.Format;
  /** What else the company prints on the box for the same Parcel. */
  readonly also?: ReadonlyArray<Format.Format>;
  readonly page: Text;
  readonly account: Fields;
  readonly from: string;
  readonly services: ReadonlyArray<Service>;
  /** What its API can do with a label. */
  readonly labels: Can;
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
 *   account: { key: Account.secret("Customer key") },
 *   from: "Your GLS office gives you this key.",
 *   services: [{ code: "96/18", title: "BusinessParcel" }],
 *   labels: Labels.byHand,
 * });
 *
 * Gls.link({ number: "61771000000123", postalCode: "35500" });
 * ```
 */
export const make = <
  const Id extends string,
  const Text extends string,
  const Fields extends Account.Fields,
  const Can extends Labels | undefined,
>(
  id: Id,
  {
    title,
    number: format,
    also = [],
    page: text,
    account,
    from,
    services,
    labels,
  }: Options<Page.Address<Text, "number" | "postalCode"> & Text, Fields, Can>,
) => {
  const number = Schema.String.check(
    Schema.makeFilter((given) => Result.isSuccess(format.read(given)) || `a number of ${title}`),
  ).pipe(Schema.brand("ParcelNumber"));
  const page = Page.make(text, { number, postalCode: PostalCode });
  const fromLink = Schema.decodeUnknownOption(page);
  const onSticker = Format.union(format, ...also);
  const toLink = Schema.encodeUnknownOption(page);

  const Key = Context.Service<Provider<Id>, Connect<Fields, Can>>(`@mze-store/carriers/${id}`);

  return {
    id,
    title,
    page,
    account,
    from,
    services,
    labels,
    connect: (given): Effect.Effect<Does<Can>, Refused, Provider<Id>> =>
      Option.match(Account.read(account, given), {
        onNone: () =>
          Effect.fail(
            new Refused({
              said: "Something is missing.",
              about: Object.keys(Account.mistakes(account, given)),
            }),
          ),
        onSome: (read) => Effect.map(Key, (connect) => connect(read)),
      }),
    toLayer: (connect) => Layer.effect(Key, connect),
    read: (given) =>
      Option.match(Option.flatMap(fromLink(given.trim()), numberIn), {
        onNone: () => onSticker.read(tidy(given)),
        // Nobody else has this page, so the link alone is the proof.
        onSome: (found) => Result.succeed({ number: found.number, size: 1 }),
      }),
    link: (tracked) => toLink(tracked),
  } satisfies Carrier<Id, Fields, typeof page, Can>;
};
