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
  /** 귀가 time while the departure is recorded (DEC-117); null otherwise or from an older server. */
  departedAt: string | null;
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
  const departedAt = typeof record.departedAt === "string" ? record.departedAt : null;
  return { status, code: status === "AVAILABLE" ? code : null, checkedIn, checkedInAt, departedAt };
}

function unexpected(): ApiError {
  return new ApiError({ status: 200, code: "UNEXPECTED" });
}

/**
 * A Kakao family's one arrival QR (DEC-135, `GET /participant/check-in/family`): the session's own, so it
 * sends no `participantId`. `members` are the family's people by id, oldest first; the names come from
 * `home.family`. 404 means no family value (no Kakao link, or no QR secret on the server).
 */
export type FamilyCheckIn = {
  status: ParticipantCheckInStatus;
  code: string | null;
  members: { participantId: string; checkedIn: boolean; checkedInAt: string | null; departedAt: string | null }[];
};

export function getFamilyCheckIn(signal?: AbortSignal): Promise<FamilyCheckIn> {
  return apiRequest<unknown>("/api/v1/participant/check-in/family", { signal }).then(parseFamily);
}

function parseFamily(value: unknown): FamilyCheckIn {
  const base = parse(value);
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.members)) throw unexpected();
  const members = record.members.map((member: unknown) => {
    if (typeof member !== "object" || member === null) throw unexpected();
    const item = member as Record<string, unknown>;
    if (typeof item.participantId !== "string") throw unexpected();
    const checkedIn = item.checkedIn === true;
    return {
      participantId: item.participantId,
      checkedIn,
      checkedInAt: checkedIn && typeof item.checkedInAt === "string" ? item.checkedInAt : null,
      departedAt: typeof item.departedAt === "string" ? item.departedAt : null,
    };
  });
  return { status: base.status, code: base.code, members };
}
