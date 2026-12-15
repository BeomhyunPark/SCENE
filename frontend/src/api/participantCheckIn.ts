import { memberQuery } from "./participant";
import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * The participant's own arrival QR (#283, DEC-071). `code` is set only while `status` is AVAILABLE.
 * A 404 RESOURCE_NOT_FOUND means the server has no QR secret, so there is no usable value to show.
 * Only the participant offline copy (B6 #549, `components/participant/offlineSnapshot.ts`) writes it to
 * web storage, and removes it on logout, a lost session or another sign-in. Nothing else stores it.
 */
/**
 * `NOT_STARTED` is no longer sent (DEC-111: the QR shows in DRAFT too). It stays readable only for an
 * offline copy saved before, which shows the plain "보여 줄 수 없어요" line until the next read.
 */
export type ParticipantCheckInStatus = "AVAILABLE" | "NOT_STARTED" | "ENDED" | "NOT_ELIGIBLE";

export type ParticipantCheckIn = {
  status: ParticipantCheckInStatus;
  code: string | null;
  checkedIn: boolean;
  checkedInAt: string | null;
};

const STATUSES: readonly string[] = ["AVAILABLE", "NOT_STARTED", "ENDED", "NOT_ELIGIBLE"];

/** `memberId`: a family member's QR (DEC-130 §5); omitted for the signed-in person. */
export function getParticipantCheckIn(signal?: AbortSignal, memberId?: string | null): Promise<ParticipantCheckIn> {
  return apiRequest<unknown>(`/api/v1/participant/check-in${memberQuery(memberId)}`, { signal }).then(parse);
}

function parse(value: unknown): ParticipantCheckIn {
  if (
    typeof value !== "object" ||
    value === null ||
    !("status" in value) ||
    typeof value.status !== "string" ||
    !STATUSES.includes(value.status)
  ) {
    throw unexpected();
  }
  const record = value as Record<string, unknown>;
  const status = record.status as ParticipantCheckInStatus;
  const code = typeof record.code === "string" && record.code.length > 0 ? record.code : null;
  if (status === "AVAILABLE" && code === null) throw unexpected();
  const checkedIn = record.checkedIn === true;
  const checkedInAt = checkedIn && typeof record.checkedInAt === "string" ? record.checkedInAt : null;
  return { status, code: status === "AVAILABLE" ? code : null, checkedIn, checkedInAt };
}

function unexpected(): ApiError {
  return new ApiError({ status: 200, code: "UNEXPECTED" });
}
