import { Array, Option, Result } from "effect";
import type { Record } from "effect";
import type { PostalCode } from "./postal-code";

/**
 * A piece of a number, as a set of texts. Its size is how many texts the set has, and that is what a
 * fit proves: few texts fit in a small set, so one that does is hardly there by chance.
 */
export interface Part<out Type extends string = string> {
  readonly _tag: "Part";
  readonly pattern: string;
  readonly size: number;
  readonly "~type"?: Type;
}

/** The sign that the company computes from the text before it. It adds no texts to a format. */
export interface Check {
  readonly _tag: "Check";
  readonly pattern: string;
  readonly sign: (before: string) => string;
}

export type Parts = Record.ReadonlyRecord<string, Part | Check>;

/** What a text says, part by part. A check says nothing new, so it is not here. */
export type Said<Of extends Parts> = {
  readonly [Name in keyof Of as Of[Name] extends Part ? Name : never]: Of[Name] extends Part<
    infer Type
  >
    ? Type
    : never;
};

/** What the sticker of one box can say beside the number of its Parcel. */
export interface OnBox {
  /** Which box of the Parcel it is. */
  readonly box?: string;
  /** Where the box goes. */
  readonly to?: PostalCode;
}

/** A Parcel Number that somebody found in a text. */
export interface Seen extends OnBox {
  readonly number: string;
  /** How many texts the format allows. Infinity when the company does not publish one. */
  readonly size: number;
}

/** Why a text does not fit: another format, or this one with a wrong sign in it. */
export type Miss = "format" | "check";

/** A way to read a Parcel Number in a text. */
export interface Format {
  readonly read: (text: string) => Result.Result<Seen, Miss>;
}

/** A format with named parts, which also writes a text from them. */
export interface Struct<Type> extends Format {
  readonly size: number;
  readonly parts: (text: string) => Result.Result<Type, Miss>;
  readonly write: (said: Type) => string;
}

const part = <Type extends string = string>(pattern: string, size: number): Part<Type> => ({
  _tag: "Part",
  pattern,
  size,
});

export const digits = (length: number): Part => part(`\\d{${length}}`, 10 ** length);

export const letters = (length: number): Part => part(`[A-Z]{${length}}`, 26 ** length);

/** Digits and letters, when the company mixes them. */
export const signs = (length: number): Part => part(`[A-Z0-9]{${length}}`, 36 ** length);

/** One of these texts, and no other. */
export const oneOf = <const Texts extends Array.NonEmptyReadonlyArray<string>>(
  ...texts: Texts
): Part<Texts[number]> => part(texts.join("|"), texts.length);

const PROVINCE = String.raw`0[1-9]|[1-4]\d|5[0-2]`;

/** The two digits that start each postal code of a Province: 35 is Las Palmas. */
export const province: Part = part(PROVINCE, 52);

export const postalCode: Part<PostalCode> = part(`(?:${PROVINCE})\\d{3}`, 52_000);

/** A day of this century: 20270102. */
export const day: Part = part(String.raw`20\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])`, 37_200);

const weigh = (text: string, weights: ReadonlyArray<number>): number =>
  Array.zip(Array.fromIterable(text), weights).reduce(
    (sum, [sign, weight]) => sum + Number(sign) * weight,
    0,
  );

/**
 * The check digit of GS1, the one of every barcode in a shop: from the right, the digits count three
 * times and once. It finds each digit that is wrong.
 */
export const gs1: Check = {
  _tag: "Check",
  pattern: String.raw`\d`,
  sign: (before) => {
    const weights = Array.makeBy(before.length, (index) => ((before.length - index) % 2 ? 3 : 1));

    return String((10 - (weigh(before, weights) % 10)) % 10);
  },
};

/** The check digit of S10, the format that all post offices share: `RR123456785ES`. */
export const s10: Check = {
  _tag: "Check",
  pattern: String.raw`\d`,
  sign: (before) => {
    const digit = 11 - (weigh(before.replaceAll(/\D/gu, ""), [8, 6, 4, 2, 3, 5, 9, 7]) % 11);

    return String(digit === 10 ? 0 : digit === 11 ? 5 : digit);
  },
};

const NIF = "TRWAGMYFPDXBNJZSQVHLCKE";

/** The letter of a Spanish tax ID. Here it counts the ASCII codes of all the signs before it. */
export const nif: Check = {
  _tag: "Check",
  pattern: `[${NIF}]`,
  sign: (before) => {
    const sum = Array.fromIterable(before).reduce((total, sign) => total + sign.charCodeAt(0), 0);

    return NIF.charAt(sum % NIF.length);
  },
};

/**
 * A number, as its parts from left to right.
 *
 * @example
 * ```ts
 * const Number = Format.make({ serial: Format.digits(15), check: Format.gs1 });
 *
 * Number.write({ serial: "633000200123898" }); // "6330002001238987"
 * Number.parts("6330002001238978"); // Result.fail("check")
 * ```
 */
export const make = <const Of extends Parts>(of: Of): Struct<Said<Of>> => {
  const entries = Object.entries(of);
  const pattern = new RegExp(
    `^${entries.map(([name, each]) => `(?<${name}>${each.pattern})`).join("")}$`,
    "u",
  );
  const size = entries.reduce(
    (product, [, each]) => product * (each._tag === "Part" ? each.size : 1),
    1,
  );
  const write = (said: Said<Of>): string => {
    const texts: Record.ReadonlyRecord<string, string> = said;

    return entries.reduce(
      (text, [name, each]) => text + (each._tag === "Part" ? (texts[name] ?? "") : each.sign(text)),
      "",
    );
  };
  const parts = (text: string): Result.Result<Said<Of>, Miss> => {
    const groups = pattern.exec(text)?.groups;
    if (!groups) {
      return Result.fail("format");
    }
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- A RegExp forgets the names and what each pattern proved.
    const said = Object.fromEntries(
      entries.flatMap(([name, each]) => (each._tag === "Part" ? [[name, groups[name]]] : [])),
    ) as Said<Of>;

    return write(said) === text ? Result.succeed(said) : Result.fail("check");
  };

  return {
    size,
    write,
    parts,
    read: (text) => Result.map(parts(text), () => ({ number: text, size })),
  };
};

/**
 * Another text that the company prints for the same Parcel, such as the barcode of one box.
 *
 * @example
 * ```ts
 * Format.to(Box, Number, ({ serial }) => ({ serial }));
 * ```
 */
export const to = <From extends OnBox, Into>(
  from: Struct<From>,
  into: Struct<Into>,
  through: (said: From) => Into,
): Format => ({
  read: (text) =>
    Result.map(from.parts(text), (said) => ({
      number: into.write(through(said)),
      size: from.size,
      ...(said.box !== undefined && { box: said.box }),
      ...(said.to !== undefined && { to: said.to }),
    })),
});

const open = (pattern: RegExp): Format => ({
  read: (text) =>
    pattern.test(text)
      ? Result.succeed({ number: text, size: Number.POSITIVE_INFINITY })
      : Result.fail("format"),
});

/**
 * The numbers of a company that does not publish their format. A fit proves nothing, and it has to be
 * generous: a number that we refuse by mistake stops a person who has the box in their hands.
 */
export const anySigns = (min: number, max: number): Format =>
  open(new RegExp(`^[A-Z0-9]{${min},${max}}$`, "u"));

/** The same, for a company that never prints a letter. */
export const anyDigits = (min: number, max: number): Format =>
  open(new RegExp(`^\\d{${min},${max}}$`, "u"));

/** One of several formats. The smallest one that fits is the one that counts. */
export const union = (...formats: Array.NonEmptyReadonlyArray<Format>): Format => ({
  read: (text) => {
    const [fits, misses] = Array.separate(formats.map(({ read }) => read(text)));

    return Option.match(Array.head(fits.toSorted((one, other) => one.size - other.size)), {
      onNone: () => Result.fail(misses.includes("check") ? "check" : "format"),
      onSome: Result.succeed,
    });
  },
});
