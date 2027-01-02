import { Effect, Schema, SchemaIssue } from "effect";
import type { Array } from "effect";
import { PostalCode } from "./postal-code";

const Text = Schema.Trim.check(Schema.isNonEmpty({ message: "It is empty." }));

/** The weight of a closed box. The companies round it up, so it is never nothing. */
export const Grams = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: 100_000 }, { message: "It weighs up to 100 kg." }),
).pipe(Schema.brand("Grams"));
export type Grams = typeof Grams.Type;

/** People write the same telephone as `+34 600 00 00 00` and as `600000000`. */
const national = (given: string): string =>
  given.replaceAll(/[^\d+]/gu, "").replace(/^(?:\+|00)34/u, "");

const Phone = Schema.String.check(
  Schema.makeFilter(
    (given) =>
      /^[6-9]\d{8}$/u.test(national(given)) || "It is not a Spanish number of nine digits.",
  ),
);

/** A door in Spain with a person behind it. */
export const Place = Schema.Struct({
  name: Text,
  /** The street and everything else until the door, on one line. */
  address: Text,
  city: Text,
  postalCode: PostalCode,
  phone: Phone,
});
export type Place = typeof Place.Type;

/** What a company has to know before it makes a label. */
export const Parcel = Schema.Struct({
  /** The code of one of its services. */
  service: Text,
  /** What the shop calls it. The company prints it on the label. */
  reference: Text,
  from: Place,
  to: Place,
  /** The weight of each box. */
  boxes: Schema.NonEmptyArray(Grams),
});
export type Parcel = typeof Parcel.Type;

const sides = <const Side extends "from" | "to">(side: Side) =>
  [
    `${side}.name`,
    `${side}.address`,
    `${side}.city`,
    `${side}.postalCode`,
    `${side}.phone`,
  ] as const satisfies ReadonlyArray<`${Side}.${keyof Place}`>;

/** A part of a Parcel, by its name in `Parcel`. */
export const Part = Schema.Literals(["service", "boxes", ...sides("from"), ...sides("to")]);
export type Part = typeof Part.Type;

/** The company accepts the account, and not this Parcel. Somebody has to change the Parcel. */
export class Declined extends Schema.TaggedError<Declined>()("Declined", {
  /** What the company said, in its own words. */
  said: Schema.String,
  /** The parts that it means. Empty when it does not say. */
  about: Schema.Array(Part),
}) {
  override get message(): string {
    return this.said;
  }
}

/** What a company gives back for a Parcel. */
export interface Sent {
  /** The Parcel Number: the one that the company follows. */
  readonly number: string;
  /** What the company calls all the boxes together. */
  readonly whole: string;
  /** What it calls each box. */
  readonly boxes: Array.NonEmptyReadonlyArray<string>;
}

export const telephone = ({ phone }: Place): string => national(phone);

export const weight = ({ boxes }: Parcel): number => boxes.reduce((sum, grams) => sum + grams, 0);

const why = SchemaIssue.makeFormatterStandardSchemaV1();
const decode = Schema.decodeUnknownEffect(Parcel);

/** Checks a Parcel before anybody asks a company. It names the first part that is not right. */
export const read = (given: typeof Parcel.Encoded): Effect.Effect<Parcel, Declined> =>
  Effect.mapError(decode(given), ({ issue }) => {
    const first = why(issue).issues[0];
    const path = (first?.path ?? []).map(String).join(".");

    return new Declined({
      said: first?.message ?? "It is not right.",
      about: Part.literals.filter((part) => path.startsWith(part)),
    });
  });
