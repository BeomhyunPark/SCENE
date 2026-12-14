import { apiRequest } from "./client";

/**
 * 행사 개요 (#1208): why the event is held, who it is for, and its budget in won. All optional; the
 * AI 준비 일정 reads them. PUT replaces all three, so an empty field clears it.
 */
export type EventOverview = { purpose: string | null; audience: string | null; budgetWon: number | null };

export const EMPTY_OVERVIEW: EventOverview = { purpose: null, audience: null, budgetWon: null };

export function getEventOverview(eventId: string, signal?: AbortSignal): Promise<EventOverview> {
  return apiRequest<EventOverview>(`/api/v1/operator/events/${eventId}/overview`, { signal });
}

export function putEventOverview(eventId: string, overview: EventOverview): Promise<EventOverview> {
  return apiRequest<EventOverview>(`/api/v1/operator/events/${eventId}/overview`, { method: "PUT", body: overview });
}

/** True when no field holds anything, so there is nothing to save on create. */
export function isEmptyOverview(overview: EventOverview): boolean {
  return !overview.purpose && !overview.audience && overview.budgetWon === null;
}

/** The budget box takes 만 원: "300" → 3,000,000 won, "0.5" → 5,000. Blank is null; anything not a number is NaN. */
export function budgetFromManWon(text: string): number | null {
  const digits = text.replace(/[,\s]/g, "");
  if (!digits) return null;
  if (!/^\d+(\.\d+)?$/.test(digits)) return Number.NaN;
  return Math.round(Number(digits) * 10_000);
}

/** Back into the box: 3,000,000 → "300". A budget not a whole 만 원 keeps its decimals. */
export function manWonText(budgetWon: number | null): string {
  if (budgetWon === null) return "";
  return String(budgetWon / 10_000);
}

/** True when the 만 원 text cannot be saved: not a number, or over 100억 원 (the server's limit). */
export function budgetInvalid(text: string): boolean {
  const won = budgetFromManWon(text);
  return won !== null && (Number.isNaN(won) || won > 10_000_000_000);
}

/** What the three boxes hold while typing; the budget is 만 원 text. */
export type OverviewDraft = { purpose: string; audience: string; budget: string };

export const EMPTY_DRAFT: OverviewDraft = { purpose: "", audience: "", budget: "" };
