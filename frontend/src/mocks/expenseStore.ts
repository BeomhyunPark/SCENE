import { feePeople } from "./feeStore";

/**
 * 지출 (DEC-159), shaped like ExpenseService: rows newest day first, a photo per row while it is kept, and the
 * budget with other incomes. A photo is "read" by picking the next sample shop, so a click-through shows the
 * model's fill and one 확인 필요.
 */
export type MockExpense = {
  id: string;
  clientId: string;
  spentOn: string | null;
  store: string | null;
  amount: number | null;
  category: string | null;
  payer: string | null;
  repaid: boolean;
  memo: string | null;
  needsCheck: boolean;
  hasPhoto: boolean;
  version: number;
  createdAt: string;
};
type Settings = { budget: number | null; incomes: { label: string; amount: number }[]; version: number };

export const CATEGORIES = ["식비", "간식", "교통", "숙소", "물품", "인쇄", "기타"];
const rows = new Map<string, MockExpense[]>();
const photos = new Map<string, { mediaType: string; data: string }>();
const settings = new Map<string, Settings>();
let reads = 0;

const SAMPLES: [string, number, string, boolean, string][] = [
  ["이마트 원주점", 284300, "간식", true, "2027-02-26"],
  ["하나로마트 문막점", 58000, "간식", false, "2027-02-27"],
  ["다이소 원주단계점", 37400, "물품", true, "2027-02-25"],
  ["GS25 오크밸리점", 12800, "간식", true, "2027-02-26"],
];

export function resetExpenseStore(): void {
  rows.clear();
  photos.clear();
  settings.clear();
  reads = 0;
}

export function expensesOf(eventId: string): MockExpense[] {
  return [...(rows.get(eventId) ?? [])].sort((a, b) =>
    a.spentOn === b.spentOn ? b.createdAt.localeCompare(a.createdAt) : (b.spentOn ?? "9") .localeCompare(a.spentOn ?? "9"),
  );
}

export function expenseSettingsOf(eventId: string): Settings {
  return settings.get(eventId) ?? { budget: null, incomes: [], version: 0 };
}

export function saveExpenseSettings(eventId: string, value: Omit<Settings, "version">): Settings {
  const next = { ...value, version: expenseSettingsOf(eventId).version + 1 };
  settings.set(eventId, next);
  return next;
}

export function feeIncomeOf(eventId: string) {
  const paid = feePeople(eventId).filter((person) => person.paid);
  return { paidCount: paid.length, received: paid.reduce((sum, person) => sum + (person.amount ?? 0), 0) };
}

export function addExpense(
  eventId: string,
  clientId: string,
  values: Partial<MockExpense>,
  photo: { mediaType: string; data: string } | null,
): MockExpense {
  const list = rows.get(eventId) ?? [];
  const existing = list.find((row) => row.clientId === clientId);
  if (existing) return existing;
  const id = crypto.randomUUID();
  let row: MockExpense = {
    id,
    clientId,
    spentOn: values.spentOn ?? null,
    store: values.store ?? null,
    amount: values.amount ?? null,
    category: values.category ?? null,
    payer: values.payer ?? null,
    repaid: false,
    memo: values.memo ?? null,
    needsCheck: photo !== null || values.amount == null,
    hasPhoto: photo !== null,
    version: 1,
    createdAt: new Date().toISOString(),
  };
  if (photo) {
    photos.set(id, photo);
    const [store, amount, category, sure, spentOn] = SAMPLES[reads++ % SAMPLES.length];
    row = { ...row, spentOn, store, amount, category, needsCheck: !sure };
  }
  rows.set(eventId, [...list, row]);
  return row;
}

export function updateExpense(eventId: string, id: string, change: Partial<MockExpense>): MockExpense | null {
  const list = rows.get(eventId) ?? [];
  const row = list.find((item) => item.id === id);
  if (!row) return null;
  const next: MockExpense = { ...row, ...change, needsCheck: false, version: row.version + 1 };
  if (!next.payer) next.repaid = false;
  rows.set(
    eventId,
    list.map((item) => (item.id === id ? next : item)),
  );
  return next;
}

export function deleteExpense(eventId: string, id: string): boolean {
  const list = rows.get(eventId) ?? [];
  if (!list.some((item) => item.id === id)) return false;
  rows.set(
    eventId,
    list.filter((item) => item.id !== id),
  );
  photos.delete(id);
  return true;
}

export function expensePhotoOf(id: string) {
  return photos.get(id) ?? null;
}
