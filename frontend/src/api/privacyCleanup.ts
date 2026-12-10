import { apiRequest } from "./client";
import { ApiError } from "./errors";
import type { LifecycleStatus } from "./events";

/**
 * 행사 후 참가자 개인정보 삭제 (DEC-113). Event OWNER or organization OWNER, ended or archived event.
 * `participants` is how many people the event still holds; `lastRun` is null until it has run.
 */
export type PrivacyCleanup = {
  eventStatus: LifecycleStatus;
  participants: number;
  lastRun: { executedAt: string; executedByDisplayName: string; deletedParticipants: number } | null;
};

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
      typeof run.executedByDisplayName !== "string" ||
      typeof run.deletedParticipants !== "number"
    ) {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    lastRun = {
      executedAt: run.executedAt,
      executedByDisplayName: run.executedByDisplayName,
      deletedParticipants: run.deletedParticipants,
    };
  }
  return { eventStatus: value.eventStatus as LifecycleStatus, participants: value.participants, lastRun };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
