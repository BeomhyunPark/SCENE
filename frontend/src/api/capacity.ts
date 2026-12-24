import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 정원과 대기 (DEC-158, #1425). An event with no seats takes everyone as before. With seats a
 * person is 확정 (seated) or 대기 (waiting); the waiting are left out of every count, board,
 * check-in and fee.
 */
export type CapacityMethod = "FIRST_COME" | "LOTTERY" | "MANUAL";

export const CAPACITY_SEATS_MAX = 100_000;

export const METHOD_LABELS: Record<CapacityMethod, string> = {
  FIRST_COME: "먼저 온 순서",
  LOTTERY: "추첨",
  MANUAL: "직접 고르기",
};

export type CapacitySettings = {
  seats: number;
  method: CapacityMethod;
  /** Set once a lottery was drawn. */
  draw: { drawnAt: string; drawnBy: string | null } | null;
  version: number;
};

export type CapacityState = {
  /** Null when the event takes everyone. */
  settings: CapacitySettings | null;
  confirmed: number;
  waiting: number;
};

/** One person waiting for a seat on the 참가 현황 table. */
export type WaitingApplicant = {
  applicationId: string;
  participantId: string;
  name: string;
  appliedAt: string | null;
  /** Place in line from 1, or null before a draw. */
  position: number | null;
  /** People of the same Kakao account or phone in line, this person included. */
  family: number;
};

/** What a waiting participant sees about their own seat. */
export type ParticipantSeat = {
  status: "WAITING";
  method: CapacityMethod;
  beforeDraw: boolean;
  /** Place in line from 1; null before a draw or when operators choose. */
  position: number | null;
};

/** What the apply page tells before submit: null when a new applicant is seated now. */
export type Admission = "WAIT" | "LOTTERY" | "MANUAL" | null;

const base = (eventId: string) => `/api/v1/operator/events/${eventId}/capacity`;

export function getCapacity(eventId: string, signal?: AbortSignal): Promise<CapacityState> {
  return apiRequest<unknown>(base(eventId), { signal }).then(parseState);
}

export function saveCapacity(
  eventId: string,
  values: { seats: number; method: CapacityMethod },
  expectedVersion: number,
): Promise<CapacityState> {
  return apiRequest<unknown>(base(eventId), { method: "PUT", body: { ...values, expectedVersion } }).then(parseState);
}

export function removeCapacity(eventId: string, expectedVersion: number): Promise<CapacityState> {
  return apiRequest<unknown>(`${base(eventId)}?expectedVersion=${expectedVersion}`, { method: "DELETE" }).then(parseState);
}

export function drawCapacity(eventId: string): Promise<CapacityState> {
  return apiRequest<unknown>(`${base(eventId)}/draw`, { method: "POST" }).then(parseState);
}

export function confirmSeat(eventId: string, participantId: string): Promise<{ result: string }> {
  return apiRequest<unknown>(`${base(eventId)}/participants/${participantId}/confirm`, { method: "POST" }).then((value) => {
    if (!isRecord(value) || typeof value.result !== "string") unexpected();
    return { result: value.result };
  });
}

export function parseState(value: unknown): CapacityState {
  if (!isRecord(value) || typeof value.confirmed !== "number" || typeof value.waiting !== "number") unexpected();
  return { settings: parseSettings(value.settings), confirmed: value.confirmed, waiting: value.waiting };
}

function parseSettings(value: unknown): CapacitySettings | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || typeof value.seats !== "number" || !isMethod(value.method) || typeof value.version !== "number") {
    unexpected();
  }
  const draw = isRecord(value.draw) && typeof value.draw.drawnAt === "string"
    ? { drawnAt: value.draw.drawnAt, drawnBy: typeof value.draw.drawnBy === "string" ? value.draw.drawnBy : null }
    : null;
  return { seats: value.seats, method: value.method, draw, version: value.version };
}

/** The table's `waiting`; an older server sends none, which is an empty line. */
export function parseWaiting(value: unknown): WaitingApplicant[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((item) => ({
    applicationId: String(item.applicationId ?? ""),
    participantId: String(item.participantId ?? ""),
    name: typeof item.name === "string" ? item.name : "",
    appliedAt: typeof item.appliedAt === "string" ? item.appliedAt : null,
    position: typeof item.position === "number" ? item.position : null,
    family: typeof item.family === "number" ? item.family : 1,
  }));
}

export function parseSeat(value: unknown): ParticipantSeat | null {
  if (!isRecord(value) || value.status !== "WAITING") return null;
  return {
    status: "WAITING",
    method: isMethod(value.method) ? value.method : "MANUAL",
    beforeDraw: value.beforeDraw === true,
    position: typeof value.position === "number" ? value.position : null,
  };
}

/** `home.seats`: participant id to their seat; a missing person holds one. */
export function parseSeats(value: unknown): Record<string, ParticipantSeat> {
  const seats: Record<string, ParticipantSeat> = {};
  if (!isRecord(value)) return seats;
  for (const [id, item] of Object.entries(value)) {
    const seat = parseSeat(item);
    if (seat) seats[id] = seat;
  }
  return seats;
}

export function parseAdmission(value: unknown): Admission {
  return value === "WAIT" || value === "LOTTERY" || value === "MANUAL" ? value : null;
}

/** The one short line for a waiting person: "대기 3번째", "추첨 전", "확정 전". */
export function seatLabel(seat: ParticipantSeat): string {
  if (seat.beforeDraw) return "추첨 전";
  if (seat.position !== null) return `대기 ${seat.position}번째`;
  return "확정 전";
}

function isMethod(value: unknown): value is CapacityMethod {
  return value === "FIRST_COME" || value === "LOTTERY" || value === "MANUAL";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unexpected(): never {
  throw new ApiError({ status: 200, code: "UNEXPECTED" });
}
