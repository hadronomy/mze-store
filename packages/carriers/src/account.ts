import { Option, Record, Result, Schema, SchemaIssue } from "effect";
import type { Redacted } from "effect";

/** One thing that a company gives to its customer, and that the shop types in once. */
export interface Field<out Type = string | Redacted.Redacted> {
  readonly title: string;
  /** Nobody can read a secret again after it is saved. */
  readonly isSecret: boolean;
  /** People paste these from an email, so the space around the text is not a part of it. */
  readonly schema: Schema.Codec<Type, string>;
}

export type Fields = Record.ReadonlyRecord<string, Field>;

/** What a server gets: each field with its own type, and the secrets closed. */
export type Type<Of extends Fields> = {
  readonly [Name in keyof Of]: Of[Name] extends Field<infer Given> ? Given : never;
};

/** The texts of an account, by the names of its fields. */
export type Given = Record.ReadonlyRecord<string, string>;

/** How the company writes it, when it says so: `exactly: 5` is the length, in letters and digits. */
interface Options {
  readonly exactly?: number;
}

const filled = ({ exactly }: Options) => {
  const text = Schema.Trim.check(Schema.isNonEmpty({ message: "It is empty." }));

  return exactly === undefined
    ? text
    : text.check(
        Schema.isPattern(new RegExp(`^[A-Za-z0-9]{${exactly}}$`, "u"), {
          message: `It has ${exactly} letters or digits.`,
        }),
      );
};

export const text = (title: string, options: Options = {}): Field<string> => ({
  title,
  isSecret: false,
  schema: filled(options),
});

export const secret = (title: string): Field<Redacted.Redacted> => ({
  title,
  isSecret: true,
  schema: Schema.RedactedFromValue(filled({})),
});

const why = SchemaIssue.makeFormatterStandardSchemaV1();

/** What is wrong with each text, by the name of its field. Empty when all of them can be an account. */
export const mistakes = (fields: Fields, given: Given): Record.ReadonlyRecord<string, string> =>
  Record.filterMap(fields, ({ schema }, name) =>
    Result.flip(
      Result.mapError(
        Schema.decodeUnknownResult(schema)(given[name] ?? ""),
        ({ issue }) => why(issue).issues[0]?.message ?? "It is not right.",
      ),
    ),
  );

export const read = <const Of extends Fields>(fields: Of, given: Given): Option.Option<Type<Of>> =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Record.map` gives every value the same type, and each one comes from the schema of its field.
  Option.all(
    Record.map(fields, ({ schema }, name) => Schema.decodeUnknownOption(schema)(given[name] ?? "")),
  ) as Option.Option<Type<Of>>;
