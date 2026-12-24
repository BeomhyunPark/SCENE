import { apiRequest } from "./client";
import { ApiError } from "./errors";
import type { LifecycleStatus } from "./events";

/**
 * 행사 후 참가자 개인정보 삭제 (DEC-113). Event OWNER or organization OWNER, ended or archived event.
 * `participants` is how many people the event still holds; `lastRun` is null until it has run, and
 * its `executedByDisplayName` is null for the automatic run. 보관 기간 (#1395): `retentionMonths` after
 * the last day; `deleteOn` (`YYYY-MM-DD`) is the day the automatic delete runs, null without an end
 * date or anyone to delete.
 */
export type PrivacyCleanup = {
  eventStatus: LifecycleStatus;
  participants: number;
  lastRun: { executedAt: string; executedByDisplayName: string | null; deletedParticipants: number } | null;
  retentionMonths: RetentionMonths;
  deleteOn: string | null;
};

export type RetentionMonths = 1 | 3 | 6 | 12;

/** The periods an Owner can choose, longest first. 12 is the default (처리방침: 1년). */
export const RETENTION_CHOICES: readonly RetentionMonths[] = [12, 6, 3, 1];

export function isRetentionMonths(value: unknown): value is RetentionMonths {
  return value === 1 || value === 3 || value === 6 || value === 12;
}

export function getPrivacyCleanup(eventId: string, signal?: AbortSignal): Promise<PrivacyCleanup> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/privacy-cleanup`, { signal }).then(parse);
}

/** Deletes for good. `eventName` must be the event name as typed back by the operator. */
export function runPrivacyCleanup(eventId: string, eventName: string): Promise<PrivacyCleanup> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/privacy-cleanup`, {
    method: "POST",
    body: { eventName },
  }).then(parse);
}

/** 보관 기간 (#1395). Once someone applied, the server refuses a longer one (400 `VALIDATION_FAILED`). */
export function putPrivacyRetention(eventId: string, months: RetentionMonths): Promise<PrivacyCleanup> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/privacy-cleanup/retention`, {
    method: "PUT",
    body: { months },
  }).then(parse);
}

function parse(value: unknown): PrivacyCleanup {
  if (!isRecord(value) || typeof value.eventStatus !== "string" || typeof value.participants !== "number") {
    throw new ApiError({ status: 200, code: "UNEXPECTED" });
  }
  const run = value.lastRun;
  let lastRun: PrivacyCleanup["lastRun"] = null;
  if (run !== null && run !== undefined) {
    if (
      !isRecord(run) ||
      typeof run.executedAt !== "string" ||
      (run.executedByDisplayName !== null && typeof run.executedByDisplayName !== "string") ||
      typeof run.deletedParticipants !== "number"
    ) {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    lastRun = {
      executedAt: run.executedAt,
      executedByDisplayName: run.executedByDisplayName as string | null,
      deletedParticipants: run.deletedParticipants,
    };
  }
  // A server from before #1395 sends neither: the 1-year default, no day.
  const retentionMonths = isRetentionMonths(value.retentionMonths) ? value.retentionMonths : 12;
  const deleteOn = typeof value.deleteOn === "string" ? value.deleteOn : null;
  return {
    eventStatus: value.eventStatus as LifecycleStatus,
    participants: value.participants,
    lastRun,
    retentionMonths,
    deleteOn,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
