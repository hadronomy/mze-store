import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { format, inChoices, measureOf, ofVariant, parse, priceOf, readIn, Unit } from "~/content";

const Amount = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 99_999 }));

describe("Content", () => {
  it.each([
    ["100 ml", 100, "ml"],
    ["0,5 L", 500, "ml"],
    ["1.5 kg", 1500, "g"],
    ["2 x 30 ml", 60, "ml"],
    ["25 bolsitas", 25, "piece"],
    ["60 cápsulas", 60, "piece"],
    ["12", 12, "piece"],
  ])("reads “%s”", (typed, amount, unit) => {
    expect(parse(typed)).toEqual({ amount, unit });
  });

  it.each(["", "soft", "0 ml", "ml", "0"])("does not read “%s”", (typed) => {
    expect(parse(typed)).toBeUndefined();
  });

  it.each([
    ["CREMA DE ROSAS 30ML", { amount: 30, unit: "ml" }],
    ["TINTE VEGETAL 100 G", { amount: 100, unit: "g" }],
    ["Magnesio 600 mg, 60 cápsulas", { amount: 60, unit: "piece" }],
    ["Champú 250 ml (250 ml)", { amount: 250, unit: "ml" }],
    ["Pack 100 ml + 50 ml", undefined],
    ["B12 complex", undefined],
    ["Vitamina C 1000", undefined],
    ["Omega 3", undefined],
  ])("finds the content in the name “%s”", (name, content) => {
    expect(readIn(name)).toEqual(content);
  });

  it.prop("writes each content in a way that it can read", [Amount, Unit], ([amount, unit]) => {
    expect(parse(format({ amount, unit }))).toEqual({ amount, unit });
  });

  it("reads the content of each Variant from its choices", () => {
    expect(inChoices([["Rosa", "30 ml"], ["50 ml"]])).toEqual([
      { amount: 30, unit: "ml" },
      { amount: 50, unit: "ml" },
    ]);
    expect(inChoices([["30 ml"], ["Rosa"]])).toBeUndefined();
    expect(inChoices([])).toBeUndefined();
  });

  it("takes the content of a Variant from its choice first", () => {
    const product = { amount: 200, unit: "ml" } as const;
    expect(ofVariant(["Rosa", "50 ml"], product)).toEqual({ amount: 50, unit: "ml" });
    expect(ofVariant(["Rosa"], product)).toEqual(product);
  });

  it.each([
    ["200 ml", "cosmetic", "100 ml"],
    ["60 cápsulas", "supplement", "1 piece"],
    ["250 g", "food", "1 kg"],
    ["500 ml", "other", "1 l"],
    ["100 ml", "cosmetic", undefined],
    ["30 ml", "cosmetic", undefined],
    ["1 kg", "food", undefined],
    ["1 piece", "other", undefined],
  ] as const)("gives the unit price of %s of a %s for %s", (typed, kind, measure) => {
    const found = measureOf(parse(typed) ?? { amount: 0, unit: "g" }, kind);
    expect(found && format(found)).toBe(measure);
  });

  it("counts the unit price in cents", () => {
    const pack = { amount: 210, unit: "ml" } as const;
    expect(priceOf({ amount: 100, unit: "ml" }, 12.9, pack)).toBe(6.14);
  });
});
