import { Schema } from "effect";

/** What a Product is for the law, which asks for other facts about each kind. */
export const Kind = Schema.Literals(["cosmetic", "food", "supplement", "other"]);
export type Kind = typeof Kind.Type;

/** How the shop counts what is inside a pack. Litres and kilos are large amounts of the first two. */
export const Unit = Schema.Literals(["ml", "g", "piece"]);
export type Unit = typeof Unit.Type;

/** What is inside one pack. */
export const Content = Schema.Struct({
  amount: Schema.Finite.check(Schema.isGreaterThan(0)),
  unit: Unit,
});
export type Content = typeof Content.Type;

const PIECES =
  "piece|pieza|pza|unidad|unid|uds?|ud|u|c[aá]psula|c[aá]ps?|comprimido|comp|tableta|tablet|perla|bolsita|bag|sobre|ampolla|pastilla|monodosis|capsule";

/** Each way to write a unit, and how many of ours it is. */
const WORDS: ReadonlyArray<readonly [words: RegExp, unit: Unit, factor: number]> = [
  [/^(?:ml|mls|cc|mililitros?)$/u, "ml", 1],
  [/^cl$/u, "ml", 10],
  [/^(?:l|lt|ltr|litros?|litres?)$/u, "ml", 1000],
  [/^(?:mg)$/u, "g", 0.001],
  [/^(?:g|gr|grs|gramos?|grams?)$/u, "g", 1],
  [/^(?:kg|kgs|kilos?)$/u, "g", 1000],
  [new RegExp(`^(?:${PIECES})(?:e?s)?$`, "u"), "piece", 1],
];

const UNITS = `mls?|cc|mililitros?|cl|l|ltr?|litros?|litres?|mg|grs?|g|gramos?|grams?|kgs?|kilos?|(?:${PIECES})(?:e?s)?`;
/** “100 ml”, “0,5 l”, “2 x 30 ml”. A letter or a digit beside it makes it a part of something else. */
const MEASURE = new RegExp(
  `(?<![\\p{L}\\d.,])(?:(\\d{1,3}) ?[x×] ?)?(\\d{1,6}(?:[.,]\\d{1,3})?) ?(${UNITS})\\.?(?![\\p{L}\\d])`,
  "giu",
);

/** Rounds away what a computer adds to a decimal number. */
const exact = (amount: number): number => Number(amount.toPrecision(12));

/**
 * The content that a text says. Nothing when it says none, or two different
 * ones: “600 mg, 60 capsules” is a strength and a count.
 */
export const readIn = (text: string): Content | undefined => {
  const found = [...text.toLowerCase().matchAll(MEASURE)].flatMap(
    ([, times = "1", amount = "", written = ""]) => {
      const word = WORDS.find(([words]) => words.test(written));
      return word
        ? [
            {
              amount: exact(Number(times) * Number(amount.replace(",", ".")) * word[2]),
              unit: word[1],
              isStrength: written === "mg",
            },
          ]
        : [];
    },
  );
  // Beside a count, milligrams tell how strong each piece is.
  const contents = found.filter(({ isStrength }) => !isStrength);
  const [first] = contents;
  const isOne =
    first !== undefined &&
    first.amount > 0 &&
    contents.every(({ amount, unit }) => amount === first.amount && unit === first.unit);

  return isOne ? { amount: first.amount, unit: first.unit } : undefined;
};

/** The content of one Variant. “50 ml” among its choices wins over the one of the Product. */
export const ofVariant = (
  choice: ReadonlyArray<string>,
  product: Content | undefined,
): Content | undefined => readIn(choice.join(", ")) ?? product;

/** The content of each Variant, when its own choice says it. Nothing when one Variant does not. */
export const inChoices = (
  variants: ReadonlyArray<ReadonlyArray<string>>,
): ReadonlyArray<Content> | undefined => {
  const contents = variants.flatMap((choice) => ofVariant(choice, undefined) ?? []);
  return contents.length > 0 && contents.length === variants.length ? contents : undefined;
};

/** Below this, a pack needs no unit price. */
const SMALL = 50;

/**
 * The amount that the unit price of a pack is for, by Real Decreto 3423/2000:
 * a kilo or a litre, and 100 g or 100 ml for a cosmetic and a supplement.
 * Nothing when the pack is small, or when it has that amount already.
 */
export const measureOf = ({ amount, unit }: Content, kind: Kind | null): Content | undefined => {
  if (unit === "piece") {
    return amount > 1 ? { amount: 1, unit } : undefined;
  }
  const measure = kind === "cosmetic" || kind === "supplement" ? 100 : 1000;
  return amount < SMALL || amount === measure ? undefined : { amount: measure, unit };
};

/** What this much of a pack costs, in the same currency and with the same tax as the price. */
export const priceOf = (measure: Content, price: number, pack: Content): number =>
  Math.round((price * measure.amount * 100) / pack.amount) / 100;

/** What an Operator typed into a field for it. A number alone counts pieces. */
export const parse = (typed: string): Content | undefined => {
  const text = typed.trim();
  return readIn(/^\d+$/u.test(text) ? `${text} piece` : text);
};

const LARGE = { ml: "l", g: "kg" } as const;

/** “100 ml”, “1.5 l”, “25 pieces”. `parse` reads each of them back. */
export const format = ({ amount, unit }: Content): string => {
  if (unit === "piece") {
    return `${amount} ${amount === 1 ? "piece" : "pieces"}`;
  }
  return amount >= 1000 ? `${exact(amount / 1000)} ${LARGE[unit]}` : `${amount} ${unit}`;
};
