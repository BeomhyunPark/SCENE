import { apiRequest } from "./client";
import { ApiError } from "./errors";
import type { LifecycleStatus } from "./events";
import type { ItemPage } from "./types";
import { parseDeskRoom, parseLodging, type DeskRoom, type Lodging } from "./deskRoom";

/**
 * Operator check-in (#282, DEC-071). Reads need EVENT_READ or an active space OWNER·ADMIN. Check-in
 * and cancel need CHECKIN_WRITE and an ACTIVE event and carry an `Idempotency-Key`: one key per operator
 * action, sent again unchanged when that action is retried (#287, components/checkInDelivery.ts). A repeat
 * check-in or cancel is a 200 result, not an error.
 */
export type CheckInStatus = "CHECKED_IN" | "CANCELLED";
export type CheckInMethod = "QR" | "MANUAL";

/**
 * Arrival standing (E4 #456, DEC-089 Follow-up): the meal counts' clock and due slots. OVERDUE is
 * "지금까지 왔어야 하는 사람", the same people as the next meal's 아직 안 옴 on 식수 현황.
 */
export type ArrivalStatus = "ARRIVED" | "OVERDUE" | "COMING" | "PASSED" | "UNKNOWN";

export type ArrivalSlot = { slotId: string; day: number; dayLabel: string; label: string };

/** `slot` is the due slot the status is about; null when unknown or nothing is attended. */
export type RosterArrival = { status: ArrivalStatus; slot: ArrivalSlot | null };

/** Not-checked-in people by standing. `overdue + coming + passed + unknown = notCheckedIn`. */
export type SummaryArrival = {
  asOf: string;
  nextMeal: ArrivalSlot | null;
  overdue: number;
  coming: number;
  passed: number;
  unknown: number;
};

/** Why an ACTIVE event takes no check-in today for its dates (#901); null when it does. Judged by the server. */
export type CheckInDateBlock = "BEFORE_START_DATE" | "NO_START_DATE" | "AFTER_END_DATE";

/**
 * 귀가 (#964, DEC-117) on a roster item: DEPARTED is a desk record now; DUE is checked in, leaving before the
 * event's last slot from today or earlier, no record yet ("귀가 예정"); LEAVING is the same on a later day.
 * `slot` is the last attended slot from the application. The record fields are set only while DEPARTED.
 */
export type DepartureStatus = "DEPARTED" | "DUE" | "LEAVING";

export type RosterDeparture = {
  status: DepartureStatus;
  slot: ArrivalSlot | null;
  departureId: string | null;
  method: CheckInMethod | null;
  departedAt: string | null;
  departedByDisplayName: string | null;
  /** 데려간 사람 (#1229, DEC-133): free text, set only while DEPARTED and only if the desk wrote one. */
  pickedUpBy: string | null;
};

/** Over the people checked in now. */
export type SummaryDeparture = { departed: number; due: number };

export type CheckInSummary = {
  eventStatus: LifecycleStatus;
  /** "2027-01-22", or null when the event has no start date. */
  startDate: string | null;
  /** The same value check-in and cancel refuse with (409 `reason`); null on an older server. */
  dateBlock: CheckInDateBlock | null;
  total: number;
  checkedIn: number;
  notCheckedIn: number;
  /** Null when the form has no slot (or an older server). */
  arrival: SummaryArrival | null;
  /** Zeros from an older server. */
  departure: SummaryDeparture;
  /** 날마다 도착·귀가 (#1305): "2027-07-21", today in the event zone, when every count is that day's; null otherwise. */
  day?: string | null;
};

export type RosterCheckIn = {
  checkInId: string;
  status: CheckInStatus;
  method: CheckInMethod;
  checkedInAt: string;
  checkedInByDisplayName: string | null;
};

export type RosterItem = {
  participantId: string;
  /** Latest SUBMITTED application, to open the same 신청 상세 from any screen (I6 #348); null from an older server. */
  applicationId: string | null;
  name: string;
  cohort: string | null;
  /** Room of the latest room publication (G5 #460); null before it, when unassigned, or from an older server. */
  room: DeskRoom | null;
  /** Lodging state now; null from an older server. */
  lodging: Lodging | null;
  /** Only with CHECKIN_WRITE. */
  phoneLast4: string | null;
  checkIn: RosterCheckIn | null;
  /** Null when the form has no slot (or an older server). */
  arrival: RosterArrival | null;
  /** Null when not checked in or nothing to say about leaving (or an older server). */
  departure: RosterDeparture | null;
  /** The 알레르기 answer; only with CHECKIN_WRITE, null without one (or from an older server). */
  allergy: string | null;
  /** The 보호자 이름 answer for the 귀가 desk (#1229); only with CHECKIN_WRITE, never the guardian's phone. */
  guardian: string | null;
};

export type CheckIn = {
  checkInId: string;
  participantId: string;
  status: CheckInStatus;
  method: CheckInMethod;
  checkedInAt: string;
  checkedInByUserId: string | null;
  checkedInByDisplayName: string | null;
  cancelledAt: string | null;
  cancelledByUserId: string | null;
  cancelledByDisplayName: string | null;
  cancelReason: string | null;
};

export type CheckInResult = {
  result: "CHECKED_IN" | "ALREADY_CHECKED_IN";
  participant: { participantId: string; name: string; cohort: string | null };
  checkIn: CheckIn;
  /** The published room to tell right away (G5 #460); null before publication or when unassigned. */
  room: DeskRoom | null;
  lodging: Lodging | null;
};

export type CancelResult = {
  result: "CANCELLED" | "ALREADY_CANCELLED";
  checkIn: CheckIn;
};

export type Departure = {
  departureId: string;
  participantId: string;
  status: "DEPARTED" | "CANCELLED";
  method: CheckInMethod;
  departedAt: string;
  departedByDisplayName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** 데려간 사람 (#1229); a cancelled record keeps the value it had. */
  pickedUpBy: string | null;
};

export type DepartureResult = {
  result: "DEPARTED" | "ALREADY_DEPARTED";
  participant: { participantId: string; name: string; cohort: string | null };
  departure: Departure;
};

/**
 * One person of a batch (DEC-135). A person who could not be recorded is a result here, with no record:
 * APPLICATION_NOT_SUBMITTED (withdrawn) or, for a departure, NOT_CHECKED_IN.
 */
export type BatchCheckInItem = Omit<CheckInResult, "result" | "checkIn"> & {
  result: CheckInResult["result"] | "APPLICATION_NOT_SUBMITTED";
  checkIn: CheckIn | null;
};

export type BatchDepartureItem = Omit<DepartureResult, "result" | "departure"> & {
  result: DepartureResult["result"] | "APPLICATION_NOT_SUBMITTED" | "NOT_CHECKED_IN";
  departure: Departure | null;
};

export type BatchCheckInResult = { items: BatchCheckInItem[] };
export type BatchDepartureResult = { items: BatchDepartureItem[] };

/** A batch target: a family QR (or one person's), or the people picked on the roster. */
export type BatchTarget = { mode: "QR"; code: string } | { mode: "MANUAL"; participantIds: string[] };

export type DepartureCancelResult = { result: "CANCELLED" | "ALREADY_CANCELLED"; departure: Departure };

export const CANCEL_REASON_MAX = 200;
/** Every SCENE check-in QR starts with this (backend/docs/api.md "QR 값"). Others never reach the server. */
export const CHECK_IN_QR_PREFIX = "SCENE-CI1.";
/** A Kakao family's one QR (DEC-135); it goes to the batch routes, never to the one-person ones. */
export const FAMILY_QR_PREFIX = "SCENE-CF1.";
/** Most people in one batch request (DEC-135), as the server allows. */
export const BATCH_MAX = 200;
export const ROSTER_QUERY_MAX = 50;
export const ROSTER_PAGE_MAX = 100;

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function getCheckInSummary(eventId: string, signal?: AbortSignal): Promise<CheckInSummary> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/check-ins/summary`, { signal }).then(parseSummary);
}

export function listCheckInRoster(
  eventId: string,
  query: {
    q?: string;
    checkedIn?: boolean;
    arrival?: ArrivalStatus;
    departure?: DepartureStatus;
    page: number;
    size: number;
  },
  signal?: AbortSignal,
): Promise<ItemPage<RosterItem>> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/check-in-roster`, {
    query: {
      q: query.q && query.q.trim().length > 0 ? query.q.trim() : undefined,
      checkedIn: query.checkedIn,
      arrival: query.arrival,
      departure: query.departure,
      page: query.page,
      size: query.size,
    },
    signal,
  }).then(parseRoster);
}

/** The whole roster, page by page at the largest size, for the 조별 view (#288). */
export async function listAllCheckInRoster(eventId: string, signal?: AbortSignal): Promise<RosterItem[]> {
  const items: RosterItem[] = [];
  for (let page = 0; ; page += 1) {
    const result = await listCheckInRoster(eventId, { page, size: ROSTER_PAGE_MAX }, signal);
    items.push(...result.items);
    if (page + 1 >= result.page.totalPages) return items;
  }
}

export function checkInManually(
  eventId: string,
  participantId: string,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<CheckInResult> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/check-ins`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: { mode: "MANUAL", participantId },
    signal,
  }).then(parseCheckInResult);
}

export function isCheckInQr(value: string): boolean {
  return (
    (value.startsWith(CHECK_IN_QR_PREFIX) && value.length > CHECK_IN_QR_PREFIX.length) || isFamilyQr(value)
  );
}

export function isFamilyQr(value: string): boolean {
  return value.startsWith(FAMILY_QR_PREFIX) && value.length > FAMILY_QR_PREFIX.length;
}

export function checkInByQr(
  eventId: string,
  code: string,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<CheckInResult> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/check-ins`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: { mode: "QR", code },
    signal,
  }).then(parseCheckInResult);
}

export function cancelCheckIn(
  eventId: string,
  checkInId: string,
  input: { reason?: string },
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<CancelResult> {
  const reason = input.reason?.trim();
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/check-ins/${checkInId}/cancel`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: reason ? { reason } : {},
    signal,
  }).then(parseCancelResult);
}

/** 데려간 사람 (#1229): characters after trimming, as the server counts them. */
export const PICKED_UP_BY_MAX = 50;

/**
 * 귀가 (#964): the same QR and body as the arrival, its own route. Needs a current arrival check-in (409
 * `reason: NOT_CHECKED_IN`). A repeat is ALREADY_DEPARTED, not an error, and keeps the first record's
 * `pickedUpBy` (#1229), which is sent only when it is not blank.
 */
export function recordDeparture(
  eventId: string,
  target: { mode: "MANUAL"; participantId: string } | { mode: "QR"; code: string },
  idempotencyKey: string,
  signal?: AbortSignal,
  pickedUpBy?: string,
): Promise<DepartureResult> {
  const pickup = pickedUpBy?.trim();
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/departures`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: pickup ? { ...target, pickedUpBy: pickup } : target,
    signal,
  }).then(parseDepartureResult);
}

export function cancelDeparture(
  eventId: string,
  departureId: string,
  input: { reason?: string },
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DepartureCancelResult> {
  const reason = input.reason?.trim();
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/departures/${departureId}/cancel`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: reason ? { reason } : {},
    signal,
  }).then((value) => {
    if (!isRecord(value) || (value.result !== "CANCELLED" && value.result !== "ALREADY_CANCELLED")) unexpected();
    return { result: value.result, departure: parseDeparture(value.departure) };
  });
}

/**
 * Several people at once (DEC-135, api.md "여러 명 한 번에"): one Idempotency-Key for the request, the
 * same gates as one check-in, one result per person in the order judged.
 */
export function checkInBatch(
  eventId: string,
  target: BatchTarget,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<BatchCheckInResult> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/check-ins/batch`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: target,
    signal,
  }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.items)) unexpected();
    return { items: value.items.map(parseBatchCheckInItem) };
  });
}

/** 귀가 for several people at once (DEC-135); one 데려간 사람 for all, sent only when not blank. */
export function recordDepartureBatch(
  eventId: string,
  target: BatchTarget,
  idempotencyKey: string,
  signal?: AbortSignal,
  pickedUpBy?: string,
): Promise<BatchDepartureResult> {
  const pickup = pickedUpBy?.trim();
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/departures/batch`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: pickup ? { ...target, pickedUpBy: pickup } : target,
    signal,
  }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.items)) unexpected();
    return { items: value.items.map(parseBatchDepartureItem) };
  });
}

function parseBatchCheckInItem(value: unknown): BatchCheckInItem {
  if (isRecord(value) && value.result === "APPLICATION_NOT_SUBMITTED") {
    const participant = parseParticipant(value.participant);
    return { result: "APPLICATION_NOT_SUBMITTED", participant, checkIn: null, room: null, lodging: null };
  }
  return parseCheckInResult(value);
}

function parseBatchDepartureItem(value: unknown): BatchDepartureItem {
  if (isRecord(value) && (value.result === "APPLICATION_NOT_SUBMITTED" || value.result === "NOT_CHECKED_IN")) {
    return { result: value.result, participant: parseParticipant(value.participant), departure: null };
  }
  return parseDepartureResult(value);
}

function parseParticipant(value: unknown): DepartureResult["participant"] {
  if (!isRecord(value) || typeof value.participantId !== "string" || typeof value.name !== "string") unexpected();
  return { participantId: value.participantId, name: value.name, cohort: stringOrNull(value.cohort) };
}

function parseDepartureResult(value: unknown): DepartureResult {
  if (
    !isRecord(value) ||
    (value.result !== "DEPARTED" && value.result !== "ALREADY_DEPARTED") ||
    !isRecord(value.participant) ||
    typeof value.participant.participantId !== "string" ||
    typeof value.participant.name !== "string"
  ) {
    unexpected();
  }
  return {
    result: value.result,
    participant: {
      participantId: value.participant.participantId,
      name: value.participant.name,
      cohort: stringOrNull(value.participant.cohort),
    },
    departure: parseDeparture(value.departure),
  };
}

function parseDeparture(value: unknown): Departure {
  if (
    !isRecord(value) ||
    typeof value.departureId !== "string" ||
    typeof value.participantId !== "string" ||
    (value.status !== "DEPARTED" && value.status !== "CANCELLED") ||
    !isMethod(value.method) ||
    typeof value.departedAt !== "string"
  ) {
    unexpected();
  }
  return {
    departureId: value.departureId,
    participantId: value.participantId,
    status: value.status,
    method: value.method,
    departedAt: value.departedAt,
    departedByDisplayName: stringOrNull(value.departedByDisplayName),
    cancelledAt: stringOrNull(value.cancelledAt),
    cancelReason: stringOrNull(value.cancelReason),
    pickedUpBy: stringOrNull(value.pickedUpBy),
  };
}

const DEPARTURE_STATUSES: readonly DepartureStatus[] = ["DEPARTED", "DUE", "LEAVING"];

function parseRosterDeparture(value: unknown): RosterDeparture | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || !DEPARTURE_STATUSES.includes(value.status as DepartureStatus)) unexpected();
  return {
    status: value.status as DepartureStatus,
    slot: value.slot === null || value.slot === undefined ? null : parseArrivalSlot(value.slot),
    departureId: stringOrNull(value.departureId),
    method: isMethod(value.method) ? value.method : null,
    departedAt: stringOrNull(value.departedAt),
    departedByDisplayName: stringOrNull(value.departedByDisplayName),
    pickedUpBy: stringOrNull(value.pickedUpBy),
  };
}

function parseSummaryDeparture(value: unknown): SummaryDeparture {
  if (!isRecord(value) || !isCount(value.departed) || !isCount(value.due)) return { departed: 0, due: 0 };
  return { departed: value.departed, due: value.due };
}

function unexpected(): never {
  throw new ApiError({ status: 200, code: "UNEXPECTED" });
}

function parseSummary(value: unknown): CheckInSummary {
  if (
    !isRecord(value) ||
    !isLifecycleStatus(value.eventStatus) ||
    !isCount(value.total) ||
    !isCount(value.checkedIn) ||
    !isCount(value.notCheckedIn)
  ) {
    unexpected();
  }
  return {
    eventStatus: value.eventStatus,
    startDate: typeof value.startDate === "string" ? value.startDate : null,
    dateBlock: isDateBlock(value.dateBlock) ? value.dateBlock : null,
    total: value.total,
    checkedIn: value.checkedIn,
    notCheckedIn: value.notCheckedIn,
    arrival: value.arrival === null || value.arrival === undefined ? null : parseSummaryArrival(value.arrival),
    departure: parseSummaryDeparture(value.departure),
    ...(typeof value.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.day) ? { day: value.day } : {}),
  };
}

function isDateBlock(value: unknown): value is CheckInDateBlock {
  return value === "BEFORE_START_DATE" || value === "NO_START_DATE" || value === "AFTER_END_DATE";
}

function parseSummaryArrival(value: unknown): SummaryArrival {
  if (
    !isRecord(value) ||
    typeof value.asOf !== "string" ||
    !isCount(value.overdue) ||
    !isCount(value.coming) ||
    !isCount(value.passed) ||
    !isCount(value.unknown)
  ) {
    unexpected();
  }
  return {
    asOf: value.asOf,
    nextMeal: value.nextMeal === null || value.nextMeal === undefined ? null : parseArrivalSlot(value.nextMeal),
    overdue: value.overdue,
    coming: value.coming,
    passed: value.passed,
    unknown: value.unknown,
  };
}

const ARRIVAL_STATUSES: readonly ArrivalStatus[] = ["ARRIVED", "OVERDUE", "COMING", "PASSED", "UNKNOWN"];

export function parseRosterArrival(value: unknown): RosterArrival {
  if (!isRecord(value) || !ARRIVAL_STATUSES.includes(value.status as ArrivalStatus)) unexpected();
  return {
    status: value.status as ArrivalStatus,
    slot: value.slot === null || value.slot === undefined ? null : parseArrivalSlot(value.slot),
  };
}

function parseArrivalSlot(value: unknown): ArrivalSlot {
  if (
    !isRecord(value) ||
    typeof value.slotId !== "string" ||
    !isCount(value.day) ||
    typeof value.dayLabel !== "string" ||
    typeof value.label !== "string"
  ) {
    unexpected();
  }
  return { slotId: value.slotId, day: value.day, dayLabel: value.dayLabel, label: value.label };
}

function parseRoster(value: unknown): ItemPage<RosterItem> {
  if (!isRecord(value) || !Array.isArray(value.items) || !isRecord(value.page)) unexpected();
  const page = value.page;
  if (!isCount(page.number) || !isCount(page.size) || !isCount(page.totalItems) || !isCount(page.totalPages)) {
    unexpected();
  }
  return {
    items: value.items.map(parseRosterItem),
    page: { number: page.number, size: page.size, totalItems: page.totalItems, totalPages: page.totalPages },
  };
}

function parseRosterItem(value: unknown): RosterItem {
  if (
    !isRecord(value) ||
    typeof value.participantId !== "string" ||
    typeof value.name !== "string" ||
    !isNullableString(value.cohort) ||
    !isNullableString(value.phoneLast4)
  ) {
    unexpected();
  }
  return {
    participantId: value.participantId,
    applicationId: typeof value.applicationId === "string" ? value.applicationId : null,
    name: value.name,
    cohort: value.cohort,
    room: parseDeskRoom(value.room),
    lodging: parseLodging(value.lodging),
    phoneLast4: value.phoneLast4,
    checkIn: value.checkIn === null || value.checkIn === undefined ? null : parseRosterCheckIn(value.checkIn),
    arrival: value.arrival === null || value.arrival === undefined ? null : parseRosterArrival(value.arrival),
    departure: parseRosterDeparture(value.departure),
    allergy: typeof value.allergy === "string" ? value.allergy : null,
    guardian: typeof value.guardian === "string" ? value.guardian : null,
  };
}

function parseRosterCheckIn(value: unknown): RosterCheckIn {
  if (
    !isRecord(value) ||
    typeof value.checkInId !== "string" ||
    !isStatus(value.status) ||
    !isMethod(value.method) ||
    typeof value.checkedInAt !== "string" ||
    !isNullableString(value.checkedInByDisplayName ?? null)
  ) {
    unexpected();
  }
  return {
    checkInId: value.checkInId,
    status: value.status,
    method: value.method,
    checkedInAt: value.checkedInAt,
    checkedInByDisplayName: (value.checkedInByDisplayName as string | null | undefined) ?? null,
  };
}

function parseCheckIn(value: unknown): CheckIn {
  if (
    !isRecord(value) ||
    typeof value.checkInId !== "string" ||
    typeof value.participantId !== "string" ||
    !isStatus(value.status) ||
    !isMethod(value.method) ||
    typeof value.checkedInAt !== "string"
  ) {
    unexpected();
  }
  return {
    checkInId: value.checkInId,
    participantId: value.participantId,
    status: value.status,
    method: value.method,
    checkedInAt: value.checkedInAt,
    checkedInByUserId: stringOrNull(value.checkedInByUserId),
    checkedInByDisplayName: stringOrNull(value.checkedInByDisplayName),
    cancelledAt: stringOrNull(value.cancelledAt),
    cancelledByUserId: stringOrNull(value.cancelledByUserId),
    cancelledByDisplayName: stringOrNull(value.cancelledByDisplayName),
    cancelReason: stringOrNull(value.cancelReason),
  };
}

function parseCheckInResult(value: unknown): CheckInResult {
  if (
    !isRecord(value) ||
    (value.result !== "CHECKED_IN" && value.result !== "ALREADY_CHECKED_IN") ||
    !isRecord(value.participant) ||
    typeof value.participant.participantId !== "string" ||
    typeof value.participant.name !== "string"
  ) {
    unexpected();
  }
  return {
    result: value.result,
    participant: {
      participantId: value.participant.participantId,
      name: value.participant.name,
      cohort: stringOrNull(value.participant.cohort),
    },
    checkIn: parseCheckIn(value.checkIn),
    room: parseDeskRoom(value.room),
    lodging: parseLodging(value.lodging),
  };
}

function parseCancelResult(value: unknown): CancelResult {
  if (!isRecord(value) || (value.result !== "CANCELLED" && value.result !== "ALREADY_CANCELLED")) unexpected();
  return { result: value.result, checkIn: parseCheckIn(value.checkIn) };
}

function isLifecycleStatus(value: unknown): value is LifecycleStatus {
  return value === "DRAFT" || value === "ACTIVE" || value === "ENDED" || value === "ARCHIVED";
}

function isStatus(value: unknown): value is CheckInStatus {
  return value === "CHECKED_IN" || value === "CANCELLED";
}

function isMethod(value: unknown): value is CheckInMethod {
  return value === "QR" || value === "MANUAL";
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
