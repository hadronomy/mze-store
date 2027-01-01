import { describe, expect, it } from "@effect/vitest";
import { automatic } from "~/snippet";

describe("the automatic snippet", () => {
  it("adds the Supplier Brand, unless the title says it", () => {
    const titleOf = (title: string, supplierBrand?: string) =>
      automatic({ title, supplierBrand, text: undefined }).title;
    expect(titleOf("Crema de aloe", "Florsol")).toBe("Crema de aloe · Florsol");
    expect(titleOf("Crema FLORSOL de aloe", "Florsol")).toBe("Crema FLORSOL de aloe");
    expect(titleOf("Crema de aloe")).toBe("Crema de aloe");
  });

  it("is one line, and ends after a whole word", () => {
    const textOf = (text: string) =>
      automatic({ title: "Aloe", supplierBrand: undefined, text }).text;
    expect(textOf("Soft.\n\nFor dry skin.")).toBe("Soft. For dry skin.");
    expect(textOf("  ")).toBeUndefined();

    const cut = textOf("Aloe vera, ".repeat(30)) ?? "";
    expect(cut.length).toBeLessThanOrEqual(156);
    expect(cut).toMatch(/Aloe vera…$|Aloe…$/u);
  });
});
