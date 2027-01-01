import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { format, inChoices, parse, readIn, Unit } from "~/content";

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
});
