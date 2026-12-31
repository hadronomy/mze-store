import { checksOf, describeCheck, summaryOf } from "~/admin/lib/odoo-day";
import type { OdooResponse } from "~/api/admin/odoo/types";

type Day = OdooResponse["day"];

const NOW = Date.parse("2027-01-08T12:02:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const DAY = 24 * 60;

const dayWith = (day: Partial<Day>): Day => ({
  from: ago(DAY),
  until: ago(0),
  check_every_ms: 5 * 60_000,
  stretches: [{ state: "answered", from: ago(DAY), until: ago(2) }],
  changes: [],
  ...day,
});

const outcomes = (day: Day, size = 1) => checksOf(day, size).map(({ outcome }) => outcome);

describe("the last 24 hours with Odoo", () => {
  it("has one line for each check, and three checks in a line on a phone", () => {
    expect(checksOf(dayWith({}), 1)).toHaveLength(288);
    expect(checksOf(dayWith({}), 3)).toHaveLength(96);
    expect(checksOf(dayWith({}), 1).at(-1)?.at.toISOString()).toBe("2027-01-08T12:00:00.000Z");
  });

  it("puts each change on the check that found it, and loses none on a phone", () => {
    const day = dayWith({
      changes: [
        { at: ago(2), product_count: 3 },
        { at: ago(61), product_count: 1 },
      ],
    });

    for (const size of [1, 3]) {
      expect(checksOf(day, size).reduce((sum, { products }) => sum + products, 0)).toBe(4);
    }
    expect(checksOf(day, 1).at(-1)?.products).toBe(3);
    expect(summaryOf(day)).toBe("4 Products changed in the last 24 hours");
  });

  it("shows a short silence, also between two good checks on a phone", () => {
    const day = dayWith({
      stretches: [
        { state: "answered", from: ago(DAY), until: ago(62) },
        { state: "silent", from: ago(57), until: ago(52) },
        { state: "answered", from: ago(52), until: ago(2) },
      ],
    });

    expect(outcomes(day).filter((outcome) => outcome === "silent")).toHaveLength(1);
    expect(outcomes(day, 3)).toContain("silent");
    expect(summaryOf(day)).toBe("Nothing changed in the last 24 hours, 5 minutes without Odoo");
  });

  it("does not say that the shop checked when Automatic was off or Medusa was away", () => {
    const day = dayWith({
      stretches: [
        { state: "off", from: ago(120), until: ago(62) },
        { state: "answered", from: ago(62), until: ago(2) },
      ],
    });

    expect(outcomes(day)[0]).toBe("unknown");
    expect(outcomes(day).filter((outcome) => outcome === "off")).toHaveLength(12);
    expect(summaryOf(day)).toBe("Nothing changed in the last 24 hours");
  });

  it("says both when Products changed and then Odoo was silent", () => {
    const at = new Date(NOW);

    expect(describeCheck({ at, outcome: "silent", products: 1 }).text).toBe(
      "1 Product changed. Odoo did not answer",
    );
    expect(describeCheck({ at, outcome: "answered", products: 2 }).text).toBe("2 Products changed");
  });
});
