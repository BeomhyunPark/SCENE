import { describe, expect, it } from "vitest";
import { expenseTotals, type ExpenseBoard, type Expense } from "./expenses";

const row = (over: Partial<Expense>): Expense => ({
  id: crypto.randomUUID(),
  clientId: "",
  spentOn: "2027-02-26",
  store: "가게",
  amount: 1000,
  category: "간식",
  payer: null,
  repaid: false,
  memo: null,
  needsCheck: false,
  hasPhoto: true,
  version: 1,
  createdAt: "",
  ...over,
});

describe("expenseTotals", () => {
  const board: ExpenseBoard = {
    settings: { budget: 3_000_000, incomes: [{ label: "교회 지원", amount: 1_000_000 }], version: 1 },
    items: [
      row({ amount: 284_300 }),
      row({ amount: 650_000, category: "교통" }),
      row({ amount: 58_000, payer: "김하은" }),
      row({ amount: 37_400, payer: "박준서", repaid: true, category: null }),
      row({ amount: null }),
    ],
    fee: { paidCount: 86, received: 5_160_000 },
    categories: [],
    aiAvailable: true,
  };

  it("sums out by category, largest first, and what is owed", () => {
    const totals = expenseTotals(board, true);
    expect(totals.spent).toBe(1_029_700);
    expect(totals.byCategory).toEqual([
      ["교통", 650_000],
      ["간식", 342_300],
      ["기타", 37_400],
    ]);
    expect(totals.owed).toEqual([["김하은", 58_000]]);
    expect(totals.income).toBe(6_160_000);
  });

  it("leaves 회비 out while it is off", () => {
    expect(expenseTotals(board, false).income).toBe(1_000_000);
  });
});
