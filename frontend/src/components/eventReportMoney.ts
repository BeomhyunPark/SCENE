import { expenseTotals, type ExpenseBoard } from "../api/expenses";

export type Side = { rows: [string, number][]; sum: number };
export type Sides = { income: Side | null; spent: Side | null; budget: number | null };

/**
 * The 정산표's own sums (expenseTotals). A side whose feature is off is not there. 개인정보 삭제 also deletes who
 * paid the 회비, so after it an event that took one shows only what was spent: the income would come out short.
 */
export function moneySides(
  board: ExpenseBoard,
  { withFee, withExpenses, cleared }: { withFee: boolean; withExpenses: boolean; cleared: boolean },
): Sides | null {
  const totals = expenseTotals(board, withFee);
  const incomes: [string, number][] = [
    ...(withFee && board.fee.received > 0 ? [[`회비 (${board.fee.paidCount}명)`, board.fee.received] as [string, number]] : []),
    ...(withExpenses ? board.settings.incomes.map((income): [string, number] => [income.label, income.amount]) : []),
  ];
  const income = incomes.length === 0 || (withFee && cleared) ? null : { rows: incomes, sum: incomes.reduce((sum, [, won]) => sum + won, 0) };
  const spent = withExpenses && totals.byCategory.length > 0 ? { rows: totals.byCategory, sum: totals.spent } : null;
  if (!income && !spent) return null;
  return { income, spent, budget: spent ? board.settings.budget : null };
}
