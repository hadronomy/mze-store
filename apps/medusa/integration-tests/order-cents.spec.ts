import { shareCents, writeCents } from "~/orders/cents";

describe("the cents of an Order", () => {
  it("gives the missing cent to the line that lost most of one", () => {
    // Three soaps for 3.5035 € each: 10.51 € together, and 10.50 € line by line.
    expect(shareCents([3.5035, 3.5039, 3.5035], 10.51)).toEqual([350, 351, 350]);
  });

  it("refuses amounts that do not belong to the total", () => {
    expect(shareCents([10, 5], 14.99)).toBeUndefined();
    expect(shareCents([10, 5], 15.03)).toBeUndefined();
  });

  it("is always exact, and never a cent away from a line", () => {
    for (let round = 0; round < 2000; round += 1) {
      const amounts = Array.from(
        { length: 1 + (round % 9) },
        () => ((1 + Math.floor(Math.random() * 9999)) / 100) * 1.07,
      );
      const total = Number(amounts.reduce((sum, amount) => sum + amount, 0).toFixed(2));
      const cents = shareCents(amounts, total) ?? [];

      expect(cents.reduce((sum, amount) => sum + amount, 0)).toBe(Math.round(total * 100));
      expect(
        cents.every((amount, index) => Math.abs(amount - (amounts[index] ?? 0) * 100) < 1),
      ).toBe(true);
    }
  });

  it("writes both cents", () => {
    expect([1400, 5, 120].map(writeCents)).toEqual(["14.00", "0.05", "1.20"]);
  });
});
