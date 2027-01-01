import { allocate, stockFor } from "~/stock/allocation";

describe("the Online Allocation", () => {
  it.each([
    { free: 5, keepBack: 1, allocation: 4 },
    { free: 5, keepBack: 0, allocation: 5 },
    { free: 1, keepBack: 3, allocation: 0 },
    { free: -4, keepBack: 1, allocation: 0 },
  ])("is $allocation of $free with $keepBack kept back", ({ allocation, ...count }) => {
    expect(allocate(count)).toBe(allocation);
  });

  it.each([
    { allocation: 4, promised: 1, unseen: 1, stock: 4 },
    { allocation: 3, promised: 1, unseen: 0, stock: 4 },
    { allocation: 0, promised: 2, unseen: 2, stock: 2 },
  ])("needs a stock of $stock for $allocation, $promised promised, and $unseen unseen", (given) => {
    expect(stockFor(given)).toBe(given.stock);
  });
});
