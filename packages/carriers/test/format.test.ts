import { describe, expect, expectTypeOf, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import type { PostalCode } from "~/postal-code";
import * as Format from "~/format";

const Box = Format.make({
  serial: Format.digits(6),
  box: Format.digits(2),
  to: Format.postalCode,
  check: Format.gs1,
});

const digitsOf = (length: number) =>
  Schema.String.check(Schema.isPattern(new RegExp(`^\\d{${length}}$`, "u")));

describe("a format", () => {
  it("knows its parts, and not its check digit", () => {
    expectTypeOf(Box.parts).returns.toEqualTypeOf<
      Result.Result<
        { readonly serial: string; readonly box: string; readonly to: PostalCode },
        Format.Miss
      >
    >();
  });

  it("is as big as the sets of its parts", () => {
    expect(Box.size).toBe(1e6 * 1e2 * 52_000);
    expect(Format.make({ product: Format.oneOf("PQ", "PK"), rest: Format.letters(1) }).size).toBe(
      52,
    );
  });

  it.prop("reads what it writes", { serial: digitsOf(6), box: digitsOf(2) }, ({ serial, box }) => {
    const Of = Format.make({ serial: Format.digits(6), box: Format.digits(2), check: Format.gs1 });

    expect(Of.parts(Of.write({ serial, box }))).toEqual(Result.succeed({ serial, box }));
  });

  it.prop(
    "finds each digit that is wrong",
    { serial: digitsOf(15), at: Schema.Int, by: Schema.Int },
    ({ serial, at, by }) => {
      const Of = Format.make({ serial: Format.digits(15), check: Format.gs1 });
      const right = Array.from(Of.write({ serial }));
      const index = Math.abs(at) % right.length;
      const wrong = right.with(index, String((Number(right[index]) + 1 + (Math.abs(by) % 9)) % 10));

      expect(Of.parts(wrong.join(""))).toEqual(Result.fail("check"));
    },
  );

  it("does not take a place that is not in Spain", () => {
    const good = Format.make({ to: Format.postalCode });

    expect(Result.isSuccess(good.parts("35500"))).toBe(true);
    expect(good.parts("61001")).toEqual(Result.fail("format"));
  });
});

describe("the smallest format that fits", () => {
  const Any = Format.union(
    Format.anySigns(1, 20),
    Format.make({ serial: Format.digits(4) }),
    Format.make({ start: Format.oneOf("61"), serial: Format.digits(2) }),
  );

  it.each([
    ["6100", 100],
    ["7100", 10_000],
    ["ABC", Number.POSITIVE_INFINITY],
  ])("counts for %s", (text, size) => {
    expect(Any.read(text)).toEqual(Result.succeed({ number: text, size }));
  });
});
