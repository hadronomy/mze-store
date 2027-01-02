import { formatKilos, gramsIn } from "../src/admin/lib/weight";
import { needsPapers } from "~/parcels/customs";

describe("the weight of a box", () => {
  it("reads kilograms with a comma or a point", () => {
    expect(["1.4", "1,4", " 0.25 ", "2", "1.400", "3 kg"].map(gramsIn)).toEqual([
      1400, 1400, 250, 2000, 1400, 3000,
    ]);
  });

  it("is never nothing, a whole pallet, or the number of a sticker", () => {
    for (const text of ["", "0", "0.0001", "-1", "101", "heavy", "3230000082990800"]) {
      expect(gramsIn(text)).toBeUndefined();
    }
  });

  it("comes back as it was written", () => {
    for (const grams of [1, 250, 1400, 99_999]) {
      expect(gramsIn(formatKilos(grams))).toBe(grams);
    }
  });
});

describe("customs", () => {
  it("is between the islands and the rest, and not between two islands", () => {
    expect(needsPapers("38201", "35500")).toBe(false);
    expect(needsPapers("28001", "08001")).toBe(false);
    expect(needsPapers("38201", "28001")).toBe(true);
    expect(needsPapers("28001", "51001")).toBe(true);
    expect(needsPapers("51001", "52001")).toBe(true);
  });
});
