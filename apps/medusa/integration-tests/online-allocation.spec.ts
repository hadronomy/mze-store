import { allocate, stockFor } from "~/stock/allocation";

describe("the Online Allocation", () => {
  it.each([
    { free: 5, keepBack: 1, allocation: 4 },
    { free: 5, keepBack: 0, allocation: 5 },
    { free: 2.9, keepBack: 1, allocation: 1 },
    { free: 1, keepBack: 3, allocation: 0 },
    { free: -4, keepBack: 1, allocation: 0 },
  ])("is $allocation of $free with $keepBack kept back", ({ allocation, ...count }) => {
    expect(allocate(count)).toBe(allocation);
  });

  it.each([
    { allocation: 4, promised: 1, stock: 4 },
    { allocation: 0, promised: 2, stock: 2 },
  ])("needs a stock of $stock for $allocation with $promised promised", (given) => {
    expect(stockFor(given)).toBe(given.stock);
  });
});
