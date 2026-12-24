import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 지출 (DEC-159, api.md "지출"). The same keys as 회비: reading needs `FINANCE_READ`, every write `FINANCE_WRITE`.
 * Amounts are whole won. A photo is sent once, as the phone shrank it, and read by the model in the same request.
 */
export const EXPENSE_STORE_MAX = 60;
export const EXPENSE_CATEGORY_MAX = 20;
export const EXPENSE_PAYER_MAX = 30;
export const EXPENSE_MEMO_MAX = 100;
export const EXPENSE_INCOME_LABEL_MAX = 30;
export const EXPENSE_INCOMES_MAX = 10;
export const EXPENSE_AMOUNT_MAX = 1_000_000_000;

export type Expense = {
  id: string;
  clientId: string;
  /** `YYYY-MM-DD` or null. */
  spentOn: string | null;
  store: string | null;
  amount: number | null;
  category: string | null;
  /** Who paid first and gets it back; null when the event's money paid. */
  payer: string | null;
  repaid: boolean;
  memo: string | null;
  /** The model was unsure or could not read it, until someone saves the row. */
  needsCheck: boolean;
  hasPhoto: boolean;
  version: number;
  createdAt: string;
};

export type ExpenseIncome = { label: string; amount: number };
export type ExpenseSettings = { budget: number | null; incomes: ExpenseIncome[]; version: number };
export type ExpenseBoard = {
  settings: ExpenseSettings;
  items: Expense[];
  fee: { paidCount: number; received: number };
  categories: string[];
  aiAvailable: boolean;
};

export type ExpenseChange = Partial<Pick<Expense, "spentOn" | "store" | "amount" | "category" | "payer" | "repaid" | "memo">>;

const base = (eventId: string) => `/api/v1/operator/events/${eventId}/expenses`;

export function getExpenseBoard(eventId: string, signal?: AbortSignal): Promise<ExpenseBoard> {
  return apiRequest<unknown>(base(eventId), { signal }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.items)) unexpected();
    const fee = isRecord(value.fee) ? value.fee : {};
    return {
      settings: parseSettings(value.settings),
      items: value.items.map(parseExpense),
      fee: { paidCount: num(fee.paidCount) ?? 0, received: num(fee.received) ?? 0 },
      categories: Array.isArray(value.categories) ? value.categories.filter((c): c is string => typeof c === "string") : [],
      aiAvailable: value.aiAvailable === true,
    };
  });
}

/** A photo: `data` is base64 without the `data:` prefix. Sending the same `clientId` again returns the same row. */
export function addReceipt(eventId: string, clientId: string, image: { mediaType: string; data: string }): Promise<Expense> {
  return apiRequest<unknown>(base(eventId), { method: "POST", body: { clientId, image } }).then(parseExpense);
}

/** An expense without a receipt, typed in. */
export function addExpense(eventId: string, clientId: string, values: ExpenseChange): Promise<Expense> {
  return apiRequest<unknown>(base(eventId), { method: "POST", body: { clientId, ...values } }).then(parseExpense);
}

export function saveExpense(eventId: string, id: string, change: ExpenseChange, expectedVersion: number): Promise<Expense> {
  return apiRequest<unknown>(`${base(eventId)}/${id}`, { method: "PATCH", body: { ...change, expectedVersion } }).then(
    parseExpense,
  );
}

export function deleteExpense(eventId: string, id: string): Promise<void> {
  return apiRequest<void>(`${base(eventId)}/${id}`, { method: "DELETE" });
}

export function saveExpenseSettings(
  eventId: string,
  values: Pick<ExpenseSettings, "budget" | "incomes">,
  expectedVersion: number,
): Promise<ExpenseSettings> {
  return apiRequest<unknown>(`${base(eventId)}/settings`, { method: "PUT", body: { ...values, expectedVersion } }).then(
    parseSettings,
  );
}

export const expensePhotoUrl = (eventId: string, id: string) => `${base(eventId)}/${id}/photo`;
export const expenseSheetUrl = (eventId: string) => `${base(eventId)}/export`;
export const expensePhotosUrl = (eventId: string) => `${base(eventId)}/photos`;

export type ExpenseTotals = {
  spent: number;
  /** 들어온 돈: 회비 (only while `withFee`) and the other incomes. */
  income: number;
  byCategory: [string, number][];
  /** What each person who paid first still gets back, largest first. */
  owed: [string, number][];
};

export function expenseTotals(board: ExpenseBoard, withFee: boolean): ExpenseTotals {
  let spent = 0;
  const categories = new Map<string, number>();
  const owed = new Map<string, number>();
  for (const item of board.items) {
    if (item.amount === null) continue;
    spent += item.amount;
    const category = item.category ?? "기타";
    categories.set(category, (categories.get(category) ?? 0) + item.amount);
    if (item.payer && !item.repaid) owed.set(item.payer, (owed.get(item.payer) ?? 0) + item.amount);
  }
  const income = (withFee ? board.fee.received : 0) + board.settings.incomes.reduce((sum, i) => sum + i.amount, 0);
  const byLargest = (a: [string, number], b: [string, number]) => b[1] - a[1];
  return { spent, income, byCategory: [...categories].sort(byLargest), owed: [...owed].sort(byLargest) };
}

/** A new id for a photo, made when it is taken. */
export function newClientId(): string {
  return crypto.randomUUID();
}

function parseSettings(value: unknown): ExpenseSettings {
  if (!isRecord(value)) unexpected();
  const incomes = Array.isArray(value.incomes)
    ? value.incomes.flatMap((item) =>
        isRecord(item) && typeof item.label === "string" && typeof item.amount === "number"
          ? [{ label: item.label, amount: item.amount }]
          : [],
      )
    : [];
  return { budget: num(value.budget), incomes, version: num(value.version) ?? 0 };
}

export function parseExpense(value: unknown): Expense {
  if (!isRecord(value) || typeof value.id !== "string") unexpected();
  return {
    id: value.id,
    clientId: typeof value.clientId === "string" ? value.clientId : "",
    spentOn: str(value.spentOn),
    store: str(value.store),
    amount: num(value.amount),
    category: str(value.category),
    payer: str(value.payer),
    repaid: value.repaid === true,
    memo: str(value.memo),
    needsCheck: value.needsCheck === true,
    hasPhoto: value.hasPhoto === true,
    version: num(value.version) ?? 1,
    createdAt: str(value.createdAt) ?? "",
  };
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unexpected(): never {
  throw new ApiError({ status: 200, code: "UNEXPECTED" });
}
