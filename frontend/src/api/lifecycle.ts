import { apiRequest } from "./client";
import { ApiError, isApiError } from "./errors";
import type { LifecycleStatus } from "./events";

export type LifecycleOutcome = "TRANSITIONED" | "ALREADY_IN_STATE";

export type LifecycleResult = {
  outcome: LifecycleOutcome;
  lifecycleStatus: LifecycleStatus;
  lifecycleVersion: number;
  actedAs: string;
};

/** "행사 운영 시작" (DEC-111 §3): event Owner, from the first event day through the last. */
export function activateEvent(eventId: string, expectedLifecycleVersion: number): Promise<LifecycleResult> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/activate`, {
    method: "POST",
    body: { expectedLifecycleVersion },
  }).then(parseResult);
}

/**
 * Why 행사 운영 시작 is refused for the event's dates (DEC-111 §3): the server's `reason` with its date.
 * The same three cases the screen predicts before the press (`eventStart.ts`).
 */
export type ActivationBlock =
  | { reason: "NO_START_DATE" }
  | { reason: "BEFORE_START_DATE"; startDate: string }
  | { reason: "AFTER_END_DATE"; endDate: string };

/** The date reason of a refused `activate`, or null when the refusal was something else. */
export function activationBlock(error: unknown): ActivationBlock | null {
  if (!isApiError(error, "INVALID_STATE_TRANSITION")) return null;
  const { reason, startDate, endDate } = error.extensions;
  if (reason === "NO_START_DATE") return { reason };
  if (reason === "BEFORE_START_DATE" && typeof startDate === "string") return { reason, startDate };
  if (reason === "AFTER_END_DATE" && typeof endDate === "string") return { reason, endDate };
  return null;
}

export function endEvent(
  eventId: string,
  body: { expectedLifecycleVersion: number; acknowledgeWarnings?: boolean },
): Promise<LifecycleResult> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/end`, {
    method: "POST",
    body,
  }).then(parseResult);
}

export function reopenEvent(
  eventId: string,
  body: { expectedLifecycleVersion: number; reason: string },
): Promise<LifecycleResult> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/reopen`, {
    method: "POST",
    body,
  }).then(parseResult);
}

function parseResult(value: unknown): LifecycleResult {
  if (
    !isRecord(value) ||
    (value.outcome !== "TRANSITIONED" && value.outcome !== "ALREADY_IN_STATE") ||
    !isLifecycleStatus(value.lifecycleStatus) ||
    typeof value.lifecycleVersion !== "number" ||
    !Number.isFinite(value.lifecycleVersion) ||
    typeof value.actedAs !== "string"
  ) {
    throw new ApiError({ status: 200, code: "UNEXPECTED" });
  }
  return {
    outcome: value.outcome,
    lifecycleStatus: value.lifecycleStatus,
    lifecycleVersion: value.lifecycleVersion,
    actedAs: value.actedAs,
  };
}

function isLifecycleStatus(value: unknown): value is LifecycleStatus {
  return value === "DRAFT" || value === "ACTIVE" || value === "ENDED" || value === "ARCHIVED";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
