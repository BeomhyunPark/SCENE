import { memberQuery } from "./participant";
import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 참석 확인 (DEC-180): before the event every applicant says 변경 없음 or 변경 있음 once more.
 * SAME = pressed 변경 없음. EDITED = saved a changed application after the check began. CHANGING =
 * pressed 변경 있음 and has not changed anything yet. NONE = no answer. A cancelled person is out of
 * the table, so out of these counts too.
 */
export type CheckState = "SAME" | "EDITED" | "CHANGING" | "NONE";

export const CHECK_LABELS: readonly (readonly [CheckState, string])[] = [
  ["SAME", "변경 없음"],
  ["EDITED", "수정 완료"],
  ["CHANGING", "수정 전"],
  ["NONE", "답변 대기"],
];

export type AttendanceCheck = {
  /** Null before the operator starts it. The last day people can answer, "2027-02-21". */
  closesOn: string | null;
  /** Only the people asked: not someone who applied after it began. */
  states: Record<string, CheckState>;
};

/** Null when this person is not being asked now: not started, past the last day, or waiting for a seat. */
export type OwnCheck = { closesOn: string; state: CheckState } | null;

const base = (eventId: string) => `/api/v1/operator/events/${eventId}/attendance-check`;

export function getAttendanceCheck(eventId: string, signal?: AbortSignal): Promise<AttendanceCheck> {
  return apiRequest<unknown>(base(eventId), { signal }).then(parseCheck);
}

export function startAttendanceCheck(eventId: string, closesOn: string): Promise<AttendanceCheck> {
  return apiRequest<unknown>(base(eventId), { method: "PUT", body: { closesOn } }).then(parseCheck);
}

export function remindAttendanceCheck(eventId: string): Promise<void> {
  return apiRequest(`${base(eventId)}/remind`, { method: "POST" });
}

export function getOwnCheck(signal?: AbortSignal, memberId?: string | null): Promise<OwnCheck> {
  return apiRequest<unknown>(`/api/v1/participant/attendance-check${memberQuery(memberId)}`, { signal }).then(parseOwn);
}

export function answerOwnCheck(changed: boolean, memberId?: string | null): Promise<OwnCheck> {
  return apiRequest<unknown>(`/api/v1/participant/attendance-check${memberQuery(memberId)}`, {
    method: "PUT",
    body: { changed },
  }).then(parseOwn);
}

/** "2월 21일(일)" */
export function checkDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일(${"일월화수목금토"[date.getUTCDay()]})`;
}

function parseCheck(value: unknown): AttendanceCheck {
  if (!isRecord(value) || !isRecord(value.states)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
  return {
    closesOn: typeof value.closesOn === "string" ? value.closesOn : null,
    states: Object.fromEntries(Object.entries(value.states).filter((entry): entry is [string, CheckState] => isState(entry[1]))),
  };
}

function parseOwn(value: unknown): OwnCheck {
  if (!isRecord(value) || typeof value.closesOn !== "string" || !isState(value.state)) return null;
  return { closesOn: value.closesOn, state: value.state };
}

function isState(value: unknown): value is CheckState {
  return CHECK_LABELS.some(([state]) => state === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
