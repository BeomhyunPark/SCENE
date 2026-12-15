import { memberQuery } from "./participant";
import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 회비 (DEC-132, api.md "회비"). The operator list needs `FINANCE_READ` and every write `FINANCE_WRITE`;
 * STAFF and a space OWNER·ADMIN without the key get 403. Amounts are whole won.
 */
export const FEE_AMOUNT_MAX = 100_000_000;
export const FEE_GUIDE_MAX = 300;
export const FEE_MEMO_MAX = 100;

export type FeeSettings = {
  amount: number | null;
  guide: string | null;
  /** `YYYY-MM-DD` or null. */
  dueDate: string | null;
  /** 0 before the first save. */
  version: number;
};

export type FeePerson = {
  participantId: string;
  applicationId: string;
  name: string;
  cohort: string | null;
  /** What they owe: their own amount, else the event amount, else null. */
  amount: number | null;
  customAmount: number | null;
  paid: boolean;
  paidAt: string | null;
  confirmedByName: string | null;
  memo: string | null;
  /** 0 before their first change. */
  version: number;
};

export type FeeBoard = { settings: FeeSettings; people: FeePerson[] };

const base = (eventId: string) => `/api/v1/operator/events/${eventId}/fees`;

export function getFeeBoard(eventId: string, signal?: AbortSignal): Promise<FeeBoard> {
  return apiRequest<unknown>(base(eventId), { signal }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.people)) unexpected();
    return { settings: parseSettings(value.settings), people: value.people.map(parsePerson) };
  });
}

/** Replaces all three values; null clears one. */
export function saveFeeSettings(
  eventId: string,
  values: Pick<FeeSettings, "amount" | "guide" | "dueDate">,
  expectedVersion: number,
): Promise<FeeSettings> {
  return apiRequest<unknown>(`${base(eventId)}/settings`, { method: "PUT", body: { ...values, expectedVersion } }).then(
    parseSettings,
  );
}

/** Changes the given keys of one person; `customAmount: null` goes back to the event amount. */
export function saveFeePerson(
  eventId: string,
  participantId: string,
  change: Partial<Pick<FeePerson, "paid" | "customAmount" | "memo">>,
  expectedVersion: number,
): Promise<FeePerson> {
  return apiRequest<unknown>(`${base(eventId)}/people/${participantId}`, {
    method: "PATCH",
    body: { ...change, expectedVersion },
  }).then(parsePerson);
}

export type FeeTotals = { paid: number; total: number; received: number; remaining: number; priced: boolean };

/** 확인 n/m명, the sum of confirmed amounts and of the ones still to come. People without an amount add 0. */
export function feeTotals(people: readonly FeePerson[]): FeeTotals {
  let paid = 0;
  let received = 0;
  let remaining = 0;
  let priced = false;
  for (const person of people) {
    if (person.amount !== null) priced = true;
    if (person.paid) {
      paid += 1;
      received += person.amount ?? 0;
    } else {
      remaining += person.amount ?? 0;
    }
  }
  return { paid, total: people.length, received, remaining, priced };
}

/** "150,000원". */
export function won(amount: number): string {
  return `${amount.toLocaleString("ko-KR")}원`;
}

/** "150,000" or "150000" → 150000; blank → null; anything else → undefined (invalid). */
export function parseWon(text: string): number | null | undefined {
  const cleaned = text.replace(/[,\s원]/g, "");
  if (cleaned.length === 0) return null;
  if (!/^\d+$/.test(cleaned)) return undefined;
  const value = Number(cleaned);
  return value <= FEE_AMOUNT_MAX ? value : undefined;
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "2월 15일 (월)". */
export function feeDueText(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return date;
  const day = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay();
  return `${Number(match[2])}월 ${Number(match[3])}일 (${WEEKDAYS[day]})`;
}

// ---- participant ----

export type ParticipantFeeStatus = "OFF" | "NOT_ELIGIBLE" | "UNPAID" | "PAID";
export type ParticipantFee = {
  status: ParticipantFeeStatus;
  amount: number | null;
  guide: string | null;
  dueDate: string | null;
  paidAt: string | null;
};

export function getParticipantFee(signal?: AbortSignal, memberId?: string | null): Promise<ParticipantFee> {
  return apiRequest<unknown>(`/api/v1/participant/fee${memberQuery(memberId)}`, { signal }).then((value) => {
    if (!isRecord(value)) unexpected();
    const status: ParticipantFeeStatus =
      value.status === "UNPAID" || value.status === "PAID" || value.status === "NOT_ELIGIBLE" ? value.status : "OFF";
    const amount = numberOrNull(value.amount);
    return {
      status: (status === "UNPAID" || status === "PAID") && amount === null ? "OFF" : status,
      amount,
      guide: text(value.guide),
      dueDate: text(value.dueDate),
      paidAt: text(value.paidAt),
    };
  });
}

/**
 * The account number inside a 입금 안내 ("국민 123-456-78-901234 홍길동" → "123-456-78-901234"): the longest
 * run of digits and dashes with at least 6 digits, or null. The copy button copies only this.
 */
export function accountNumber(guide: string | null): string | null {
  if (!guide) return null;
  const runs = guide.match(/\d[\d -]*\d/g) ?? [];
  const best = runs
    .map((run) => run.trim())
    .filter((run) => run.replace(/\D/g, "").length >= 6)
    .sort((a, b) => b.replace(/\D/g, "").length - a.replace(/\D/g, "").length)[0];
  return best ?? null;
}

function parseSettings(value: unknown): FeeSettings {
  if (!isRecord(value)) unexpected();
  return {
    amount: numberOrNull(value.amount),
    guide: text(value.guide),
    dueDate: text(value.dueDate),
    version: typeof value.version === "number" ? value.version : 0,
  };
}

function parsePerson(value: unknown): FeePerson {
  if (!isRecord(value) || typeof value.participantId !== "string" || typeof value.name !== "string") unexpected();
  return {
    participantId: value.participantId,
    applicationId: typeof value.applicationId === "string" ? value.applicationId : "",
    name: value.name,
    cohort: text(value.cohort),
    amount: numberOrNull(value.amount),
    customAmount: numberOrNull(value.customAmount),
    paid: value.paid === true,
    paidAt: text(value.paidAt),
    confirmedByName: text(value.confirmedByName),
    memo: text(value.memo),
    version: typeof value.version === "number" ? value.version : 0,
  };
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unexpected(): never {
  throw new ApiError({ status: 200, code: "UNEXPECTED" });
}
