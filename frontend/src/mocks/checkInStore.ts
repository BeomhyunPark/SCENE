import { localEvent, localUsers } from "./fixtures/seed";
import { requireEventRead } from "./formStore";
import { allergyAnswers, arrivalStandings, guardianAnswers } from "./mealCounts";
import { eventById } from "./operatorStore";
import { checkInCandidates, kakaoFamily, kakaoOf, submittedApplicationIdOf } from "./participantStore";
import { permissionsFor } from "./taskStore";

/**
 * Shaped like CheckInController (#282). Write order follows backend/docs/api.md "체크인":
 * 404·403 NOT_A_MEMBER → 403 FORBIDDEN → 400 Idempotency-Key·body → 409 event state → 404 target
 * → same key → 409 eligibility → 200.
 *
 * QR values keep the server's shape (`SCENE-CI1.` + base64url(participant id 16 bytes ‖ 16-byte tag)) and
 * its order (prefix → base64url → 32 bytes → participant of the event → tag), but the tag is a plain
 * hash of the event and participant, not an HMAC. Mock codes come from `checkInCodeFor`.
 */
type Participant = {
  participantId: string;
  name: string;
  cohort: string | null;
  phoneLast4: string;
  submitted: boolean;
};

type Row = {
  checkInId: string;
  participantId: string;
  status: "CHECKED_IN" | "CANCELLED";
  method: "QR" | "MANUAL";
  checkedInAt: string;
  checkedInBy: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelReason: string | null;
};

type Log = {
  key: string;
  checkInId: string;
  participantId: string;
  action: "CHECKED_IN" | "CANCELLED";
  /** Who and when, read by the 기록 mock (I7 #280) like `checkin_logs`. */
  actorId?: string;
  at?: string;
};

export type CheckInFailure = {
  status: number;
  code: string;
  errors?: { field: string }[];
  eventStatus?: string;
  reason?: string;
  startDate?: string;
  endDate?: string;
};

const MAX_KEY = 100;
const MAX_REASON = 200;
const MAX_PICKED_UP_BY = 50;
const WITHDRAW_REASON = "신청 취소로 함께 취소";
const MAX_Q = 50;
const QR_PREFIX = "SCENE-CI1.";
const FAMILY_PREFIX = "SCENE-CF1.";
const BATCH_MAX = 200;
const ARRIVAL_STATUSES = ["ARRIVED", "OVERDUE", "COMING", "PASSED", "UNKNOWN"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let participants = new Map<string, Participant[]>();
let rows = new Map<string, Row[]>();
let logs = new Map<string, Log[]>();

/** 귀가 (#964): one current row per participant and the keys already used, like `departures`·`departure_logs`. */
type DepartureRow = {
  departureId: string;
  participantId: string;
  status: "DEPARTED" | "CANCELLED";
  method: "QR" | "MANUAL";
  departedAt: string;
  departedBy: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** 데려간 사람 (#1229): kept on cancel, replaced by the next record. */
  pickedUpBy: string | null;
};
let departures = new Map<string, DepartureRow[]>();
let departureKeys = new Map<string, { key: string; participantId: string; action: "DEPARTED" | "CANCELLED" }[]>();

export function resetCheckInStore(): void {
  departures = new Map();
  departureKeys = new Map();
  participants = new Map([[localEvent.eventId, seedParticipants()]]);
  rows = new Map();
  logs = new Map();
}
resetCheckInStore();

/** Test seam: an earlier check-in by the seed STAFF. */
export function seedCheckIn(eventId: string, participantId: string, at = "2027-01-15T01:42:00Z"): string {
  const row = newRow(participantId, "QR", localUsers[2].userId, at);
  rowsOf(eventId).push(row);
  return row.checkInId;
}

/** Test seam: the check-in_logs rows the mock wrote, to count how many times a resend was recorded (#287). */
export function checkInLogsOf(eventId: string): readonly { participantId: string; action: "CHECKED_IN" | "CANCELLED" }[] {
  return logsOf(eventId).map(({ participantId, action }) => ({ participantId, action }));
}

/** Test seam: a participant whose application was withdrawn after the roster was loaded. */
/** The 기록 mock (I7 #280): check-in and cancel lines with who, when and the participant's name. */
export function checkInHistoryOf(eventId: string): readonly {
  id: string;
  participantId: string;
  name: string;
  action: "CHECKED_IN" | "CANCELLED";
  actorId: string;
  at: string;
}[] {
  return logsOf(eventId).flatMap((log, index) => {
    if (!log.actorId || !log.at) return [];
    const name = participantsOf(eventId).find((item) => item.participantId === log.participantId)?.name ?? "";
    const id = `00000000-0000-4000-9000-${String(index).padStart(12, "0")}`;
    return [{ id, participantId: log.participantId, name, action: log.action, actorId: log.actorId, at: log.at }];
  });
}

export function withdrawParticipant(eventId: string, participantId: string): void {
  const found = participantsOf(eventId).find((item) => item.participantId === participantId);
  if (found) found.submitted = false;
}

/** The mock's QR value for a participant, shaped like the server's (#286). */
export function checkInCodeFor(eventId: string, participantId: string): string {
  const id = uuidBytes(participantId);
  const bytes = new Uint8Array(32);
  bytes.set(id, 0);
  bytes.set(mockTag(eventId, participantId), 16);
  return QR_PREFIX + base64url(bytes);
}

/** The mock's family QR value (DEC-135): the anchor's id and a tag over the event, anchor and account. */
export function familyCodeFor(eventId: string, anchorId: string, kakao: string): string {
  const bytes = new Uint8Array(32);
  bytes.set(uuidBytes(anchorId), 0);
  bytes.set(hashTag(`checkin-family|1|${eventId}|${anchorId}|${kakao}|0`), 16);
  return FAMILY_PREFIX + base64url(bytes);
}

/** The family a family value stands for now, or null when any part is wrong (the server's 404). */
function familyFromCode(eventId: string, code: string): string[] | null {
  if (!code.startsWith(FAMILY_PREFIX)) return null;
  const bytes = fromBase64url(code.slice(FAMILY_PREFIX.length));
  if (!bytes || bytes.length !== 32) return null;
  const anchorId = uuidString(bytes.slice(0, 16));
  const kakao = kakaoOf(eventId, anchorId);
  if (!kakao) return null;
  const expected = hashTag(`checkin-family|1|${eventId}|${anchorId}|${kakao}|0`);
  if (!expected.every((byte, index) => byte === bytes[16 + index])) return null;
  return kakaoFamily(eventId, kakao);
}

/**
 * Shaped like CheckInService.checkInBatch (DEC-135): the one-person gates once, then each person under a
 * key derived from the request's, with a withdrawn person as a result instead of an error.
 */
export function checkInBatch(eventId: string, actorId: string, key: string | null, body: unknown) {
  return batch(eventId, actorId, key, body, (participantId, personKey) => {
    const mode = (body as { mode: string }).mode;
    const one = checkIn(eventId, actorId, personKey, { mode: "MANUAL", participantId });
    if ("status" in one && one.reason === "APPLICATION_NOT_SUBMITTED") return notSubmitted(eventId, participantId);
    if ("status" in one) return one;
    const logged = logsOf(eventId).at(-1);
    if (mode === "QR" && logged?.key === personKey) currentRow(eventId, participantId)!.method = "QR";
    return { ...one, checkIn: full(currentRow(eventId, participantId)!) };
  });
}

/** Shaped like DepartureService.departBatch (DEC-135): one 데려간 사람 for all. */
export function departBatch(eventId: string, actorId: string, key: string | null, body: unknown) {
  const record = isRecord(body) ? body : {};
  return batch(eventId, actorId, key, body, (participantId, personKey) => {
    const one = depart(eventId, actorId, personKey, { mode: "MANUAL", participantId, pickedUpBy: record.pickedUpBy });
    if ("status" in one && (one.reason === "APPLICATION_NOT_SUBMITTED" || one.reason === "NOT_CHECKED_IN")) {
      const target = participantsOf(eventId).find((item) => item.participantId === participantId)!;
      return { result: one.reason, participant: { participantId, name: target.name, cohort: target.cohort }, departure: null };
    }
    if ("status" in one) return one;
    const row = departuresOf(eventId).find((item) => item.participantId === participantId);
    if (row && one.result === "DEPARTED" && record.mode === "QR") row.method = "QR";
    return row ? { ...one, departure: departureBody(row) } : one;
  });
}

function batch(
  eventId: string,
  actorId: string,
  key: string | null,
  body: unknown,
  each: (participantId: string, personKey: string) => object,
): object {
  const gate = writeGate(eventId, actorId, key);
  if (gate) return gate;
  const record = isRecord(body) ? body : null;
  const mode = record?.mode;
  if (mode !== "MANUAL" && mode !== "QR") return field("mode");
  let ids: string[] = [];
  if (mode === "QR") {
    if (typeof record?.code !== "string" || record.code.length === 0) return field("code");
  } else {
    const list = record?.participantIds;
    if (!Array.isArray(list) || list.length === 0 || list.length > BATCH_MAX) return field("participantIds");
    if (!list.every((id) => typeof id === "string" && UUID.test(id))) return field("participantIds");
    ids = [...new Set(list as string[])];
  }
  const rawPickup = record?.pickedUpBy;
  if (rawPickup !== undefined && rawPickup !== null && typeof rawPickup !== "string") return field("pickedUpBy");
  if (typeof rawPickup === "string" && [...rawPickup.trim()].length > MAX_PICKED_UP_BY) return field("pickedUpBy");
  const state = stateGate(eventId);
  if (state) return state;
  if (mode === "QR") {
    const code = record!.code as string;
    const family = code.startsWith(FAMILY_PREFIX) ? familyFromCode(eventId, code) : null;
    const one = code.startsWith(QR_PREFIX) ? participantFromCode(eventId, code) : null;
    if (!family && !one) return { status: 404, code: "RESOURCE_NOT_FOUND" };
    ids = family ?? [one!];
  }
  if (!ids.every((id) => participantsOf(eventId).some((item) => item.participantId === id))) {
    return { status: 404, code: "RESOURCE_NOT_FOUND" };
  }
  const items: object[] = [];
  for (const participantId of ids) {
    const item = each(participantId, `B1:${base64url(hashTag(key!))}:${participantId}`);
    if ("status" in item) return item;
    items.push(item);
  }
  return { items };
}

function notSubmitted(eventId: string, participantId: string) {
  const target = participantsOf(eventId).find((item) => item.participantId === participantId)!;
  return {
    result: "APPLICATION_NOT_SUBMITTED",
    participant: { participantId, name: target.name, cohort: target.cohort },
    checkIn: null,
  };
}

export function seededParticipants(): readonly { participantId: string; name: string }[] {
  return seedParticipants();
}

export function readSummary(eventId: string, actorId: string) {
  const gate = requireEventRead(eventId, actorId);
  if (gate) return gate;
  const event = eventById(eventId)!;
  const eligible = participantsOf(eventId).filter((item) => item.submitted);
  const checkedIn = eligible.filter((item) => currentRow(eventId, item.participantId)?.status === "CHECKED_IN").length;
  const standings = arrivalStandings(eventId);
  const arrival = standings.slotted
    ? {
        asOf: standings.asOf,
        nextMeal: standings.nextMeal,
        overdue: standings.counts.OVERDUE,
        coming: standings.counts.COMING,
        passed: standings.counts.PASSED,
        unknown: standings.counts.UNKNOWN,
      }
    : null;
  return {
    eventStatus: event.lifecycleStatus,
    startDate: event.startDate ?? null,
    dateBlock: dateBlock(event.lifecycleStatus, event.startDate ?? null, event.endDate ?? null),
    total: eligible.length,
    checkedIn,
    notCheckedIn: eligible.length - checkedIn,
    arrival,
    departure: {
      departed: departuresOf(eventId).filter(
        (row) => row.status === "DEPARTED" && currentRow(eventId, row.participantId)?.status === "CHECKED_IN",
      ).length,
      due: 0,
    },
    // 날마다 (#1305): today in the event zone; the mock keeps one record per person.
    day: event.checkInDaily ? seoulDay() : null,
  };
}

function seoulDay(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

export function readRoster(eventId: string, actorId: string, url: URL) {
  const gate = requireEventRead(eventId, actorId);
  if (gate) return gate;
  const canWrite = hasCheckInWrite(eventId, actorId);
  const rawQ = url.searchParams.get("q");
  let q: string | null = null;
  if (rawQ !== null) {
    q = rawQ.trim();
    if (q.length === 0 || [...q].length > MAX_Q) return field("q");
  }
  const rawChecked = url.searchParams.get("checkedIn");
  if (rawChecked !== null && rawChecked !== "true" && rawChecked !== "false") return field("checkedIn");
  const rawDeparture = url.searchParams.get("departure");
  if (rawDeparture !== null && !["DEPARTED", "DUE", "LEAVING"].includes(rawDeparture)) return field("departure");
  const rawArrival = url.searchParams.get("arrival");
  if (rawArrival !== null && !ARRIVAL_STATUSES.includes(rawArrival)) return field("arrival");
  const standings = arrivalStandings(eventId);
  const allergies = canWrite ? allergyAnswers(eventId) : new Map<string, string>();
  const guardians = canWrite ? guardianAnswers(eventId) : new Map<string, string>();
  const page = Number(url.searchParams.get("page") ?? "0");
  const size = Number(url.searchParams.get("size") ?? "50");
  if (!Number.isInteger(page) || page < 0) return field("page");
  if (!Number.isInteger(size) || size < 1) return field("size");
  if (size > 100) return { status: 400, code: "PAGE_SIZE_EXCEEDED" };

  const needle = q?.toLowerCase() ?? null;
  const byDigits = q !== null && /^\d{4}$/.test(q) && canWrite;
  const matches = participantsOf(eventId)
    .filter((item) => item.submitted)
    .filter((item) => {
      if (needle === null) return true;
      if (item.name.toLowerCase().includes(needle)) return true;
      return byDigits && item.phoneLast4 === q;
    })
    .filter((item) => {
      if (rawChecked === null) return true;
      const checked = currentRow(eventId, item.participantId)?.status === "CHECKED_IN";
      return rawChecked === "true" ? checked : !checked;
    })
    .filter((item) => rawArrival === null || standings.byParticipant.get(item.participantId)?.status === rawArrival)
    .filter((item) => rawDeparture === null || rosterDeparture(eventId, item.participantId)?.status === rawDeparture)
    .sort((a, b) => a.name.localeCompare(b.name, "ko") || a.participantId.localeCompare(b.participantId));
  const items = matches.slice(page * size, page * size + size).map((item) => {
    const row = currentRow(eventId, item.participantId);
    return {
      participantId: item.participantId,
      applicationId: submittedApplicationIdOf(eventId, item.participantId),
      name: item.name,
      cohort: item.cohort,
      phoneLast4: canWrite ? item.phoneLast4 : null,
      checkIn: row
        ? {
            checkInId: row.checkInId,
            status: row.status,
            method: row.method,
            checkedInAt: row.checkedInAt,
            checkedInByDisplayName: displayName(row.checkedInBy),
          }
        : null,
      arrival: standings.byParticipant.get(item.participantId) ?? null,
      departure: rosterDeparture(eventId, item.participantId),
      allergy: allergies.get(item.participantId) ?? null,
      guardian: guardians.get(item.participantId) ?? null,
    };
  });
  return {
    items,
    page: { number: page, size, totalItems: matches.length, totalPages: Math.ceil(matches.length / size) },
  };
}

export function checkIn(eventId: string, actorId: string, key: string | null, body: unknown) {
  const gate = writeGate(eventId, actorId, key);
  if (gate) return gate;
  const record = isRecord(body) ? body : null;
  const mode = record?.mode;
  if (mode !== "MANUAL" && mode !== "QR") return field("mode");
  if (mode === "QR" && (typeof record?.code !== "string" || record.code.length === 0)) return field("code");
  if (mode === "MANUAL" && (typeof record?.participantId !== "string" || !UUID.test(record.participantId))) {
    return field("participantId");
  }
  const state = stateGate(eventId);
  if (state) return state;
  let participantId: string;
  if (mode === "QR") {
    const decoded = participantFromCode(eventId, record!.code as string);
    if (!decoded) return { status: 404, code: "RESOURCE_NOT_FOUND" };
    participantId = decoded;
  } else {
    participantId = record!.participantId as string;
  }
  const target = participantsOf(eventId).find((item) => item.participantId === participantId);
  if (!target) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const replay = sameKey(eventId, key!, participantId, "CHECKED_IN");
  if (replay) return replay === "conflict" ? { status: 409, code: "CONFLICT" } : checkInBody("CHECKED_IN", eventId, target);
  if (!target.submitted) return { status: 409, code: "INVALID_STATE_TRANSITION", reason: "APPLICATION_NOT_SUBMITTED" };
  const existing = currentRow(eventId, participantId);
  if (existing?.status === "CHECKED_IN") return checkInBody("ALREADY_CHECKED_IN", eventId, target);
  const now = new Date().toISOString();
  if (existing) {
    Object.assign(existing, {
      status: "CHECKED_IN",
      method: mode,
      checkedInAt: now,
      checkedInBy: actorId,
      cancelledAt: null,
      cancelledBy: null,
      cancelReason: null,
    });
  } else {
    rowsOf(eventId).push(newRow(participantId, mode, actorId, now));
  }
  const row = currentRow(eventId, participantId)!;
  logsOf(eventId).push({ key: key!, checkInId: row.checkInId, participantId, action: "CHECKED_IN", actorId, at: now });
  return checkInBody("CHECKED_IN", eventId, target);
}

export function cancel(eventId: string, checkInId: string, actorId: string, key: string | null, body: unknown) {
  const gate = writeGate(eventId, actorId, key);
  if (gate) return gate;
  const record = isRecord(body) ? body : {};
  let reason: string | null = null;
  if (record.reason !== undefined && record.reason !== null) {
    if (typeof record.reason !== "string") return field("reason");
    const trimmed = record.reason.trim();
    if ([...trimmed].length > MAX_REASON) return field("reason");
    reason = trimmed.length > 0 ? trimmed : null;
  }
  const state = stateGate(eventId);
  if (state) return state;
  const row = rowsOf(eventId).find((item) => item.checkInId === checkInId);
  if (!row) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const replay = sameKey(eventId, key!, row.participantId, "CANCELLED");
  if (replay) return replay === "conflict" ? { status: 409, code: "CONFLICT" } : { result: "CANCELLED", checkIn: full(row) };
  if (row.status === "CANCELLED") return { result: "ALREADY_CANCELLED", checkIn: full(row) };
  if (departuresOf(eventId).some((item) => item.participantId === row.participantId && item.status === "DEPARTED")) {
    return { status: 409, code: "INVALID_STATE_TRANSITION", reason: "DEPARTED" };
  }
  const cancelledAt = new Date().toISOString();
  Object.assign(row, { status: "CANCELLED", cancelledAt, cancelledBy: actorId, cancelReason: reason });
  logsOf(eventId).push({
    key: key!,
    checkInId: row.checkInId,
    participantId: row.participantId,
    action: "CANCELLED",
    actorId,
    at: cancelledAt,
  });
  return { result: "CANCELLED", checkIn: full(row) };
}

/**
 * An operator withdraw cancels the arrival check-in in the same request (#915), like
 * `WithdrawnCheckIns`: no event state check, the fixed reason and a server key. Returns the arrival
 * time it cancelled, or null when there was nothing to cancel.
 */
export function cancelForWithdraw(eventId: string, participantId: string, actorId: string): string | null {
  const row = currentRow(eventId, participantId);
  if (row?.status !== "CHECKED_IN") return null;
  const cancelledAt = new Date().toISOString();
  Object.assign(row, { status: "CANCELLED", cancelledAt, cancelledBy: actorId, cancelReason: WITHDRAW_REASON });
  logsOf(eventId).push({
    key: `withdraw:${crypto.randomUUID()}`,
    checkInId: row.checkInId,
    participantId,
    action: "CANCELLED",
    actorId,
    at: cancelledAt,
  });
  return row.checkedInAt;
}

function writeGate(eventId: string, actorId: string, key: string | null): CheckInFailure | null {
  if (!eventById(eventId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) return perms;
  if (!perms.effective.includes("CHECKIN_WRITE")) return { status: 403, code: "FORBIDDEN" };
  if (key === null || key.length < 1 || key.length > MAX_KEY) return field("Idempotency-Key");
  return null;
}

function stateGate(eventId: string): CheckInFailure | null {
  const event = eventById(eventId)!;
  const status = event.lifecycleStatus;
  if (status === "DRAFT") return { status: 409, code: "INVALID_STATE_TRANSITION", eventStatus: status };
  if (status === "ENDED") return { status: 409, code: "EVENT_ENDED" };
  if (status === "ARCHIVED") return { status: 409, code: "EVENT_ARCHIVED" };
  const block = dateBlock(status, event.startDate ?? null, event.endDate ?? null);
  if (block === "BEFORE_START_DATE") return { status: 409, code: "INVALID_STATE_TRANSITION", reason: block, startDate: event.startDate! };
  if (block === "AFTER_END_DATE") return { status: 409, code: "INVALID_STATE_TRANSITION", reason: block, endDate: event.endDate! };
  if (block) return { status: 409, code: "INVALID_STATE_TRANSITION", reason: block };
  return null;
}

/** Like CheckInDay (#901): an ACTIVE event takes check-ins from its first day through its last (Korea time). */
function dateBlock(
  status: string,
  startDate: string | null,
  endDate: string | null,
  now: Date = new Date(),
): "BEFORE_START_DATE" | "NO_START_DATE" | "AFTER_END_DATE" | null {
  if (status !== "ACTIVE") return null;
  if (!startDate) return "NO_START_DATE";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  if (today < startDate) return "BEFORE_START_DATE";
  if (endDate && today > endDate) return "AFTER_END_DATE";
  return null;
}

function sameKey(eventId: string, key: string, participantId: string, action: Log["action"]): "conflict" | "replay" | null {
  const log = logsOf(eventId).find((item) => item.key === key);
  if (!log) return null;
  return log.participantId === participantId && log.action === action ? "replay" : "conflict";
}

function hasCheckInWrite(eventId: string, actorId: string): boolean {
  const perms = permissionsFor(eventId, actorId, actorId);
  return !("status" in perms) && perms.effective.includes("CHECKIN_WRITE");
}

function checkInBody(result: "CHECKED_IN" | "ALREADY_CHECKED_IN", eventId: string, target: Participant) {
  return {
    result,
    participant: { participantId: target.participantId, name: target.name, cohort: target.cohort },
    checkIn: full(currentRow(eventId, target.participantId)!),
  };
}

function full(row: Row) {
  return {
    checkInId: row.checkInId,
    participantId: row.participantId,
    status: row.status,
    method: row.method,
    checkedInAt: row.checkedInAt,
    checkedInByUserId: row.checkedInBy,
    checkedInByDisplayName: displayName(row.checkedInBy),
    cancelledAt: row.cancelledAt,
    cancelledByUserId: row.cancelledBy,
    cancelledByDisplayName: displayName(row.cancelledBy),
    cancelReason: row.cancelReason,
  };
}

function newRow(participantId: string, method: Row["method"], actorId: string, at: string): Row {
  return {
    checkInId: crypto.randomUUID(),
    participantId,
    status: "CHECKED_IN",
    method,
    checkedInAt: at,
    checkedInBy: actorId,
    cancelledAt: null,
    cancelledBy: null,
    cancelReason: null,
  };
}

/** The submitted people of an event with their 또래, for the name tags (#963). */
export function checkInTargets(eventId: string): readonly { participantId: string; name: string; cohort: string | null }[] {
  return participantsOf(eventId).filter((item) => item.submitted);
}

function participantsOf(eventId: string): Participant[] {
  const seeded = participants.get(eventId) ?? [];
  const applied = checkInCandidates(eventId)
    .filter((item) => !seeded.some((row) => row.participantId === item.participantId))
    .map((item) => ({ ...item, submitted: true }));
  return [...seeded, ...applied];
}

function rowsOf(eventId: string): Row[] {
  let list = rows.get(eventId);
  if (!list) rows.set(eventId, (list = []));
  return list;
}

function logsOf(eventId: string): Log[] {
  let list = logs.get(eventId);
  if (!list) logs.set(eventId, (list = []));
  return list;
}

/** Arrival time of a participant for the 참가 현황 table (#308), or null when not checked in. */
/** People checked in now; a date shift cancels them after a confirm (#916). */
export function checkedInCount(eventId: string): number {
  return rowsOf(eventId).filter((row) => row.status === "CHECKED_IN").length;
}

/** Cancels every current check-in with `reason`, like `CheckInReset.cancelAll` (#916). */
export function cancelAllCheckIns(eventId: string, actorId: string, reason: string): number {
  const at = new Date().toISOString();
  const current = rowsOf(eventId).filter((row) => row.status === "CHECKED_IN");
  for (const row of current) {
    Object.assign(row, { status: "CANCELLED", cancelledAt: at, cancelledBy: actorId, cancelReason: reason });
    logsOf(eventId).push({
      key: `reset:${crypto.randomUUID()}`,
      checkInId: row.checkInId,
      participantId: row.participantId,
      action: "CANCELLED",
      actorId,
      at,
    });
  }
  return current.length;
}

export function checkedInAtOf(eventId: string, participantId: string): string | null {
  const row = currentRow(eventId, participantId);
  return row?.status === "CHECKED_IN" ? row.checkedInAt : null;
}

function currentRow(eventId: string, participantId: string): Row | undefined {
  return rowsOf(eventId).find((row) => row.participantId === participantId);
}

function displayName(userId: string | null): string | null {
  if (!userId) return null;
  return localUsers.find((user) => user.userId === userId)?.displayName ?? null;
}

function field(name: string): CheckInFailure {
  return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: name }] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function seedParticipants(): Participant[] {
  const rows: [string, string | null, string][] = [
    ["김하늘", "94", "1234"],
    ["김하람", "95", "5678"],
    ["박서준", "96", "2468"],
    ["이수아", "94", "1357"],
    ["이수아", "97", "8642"],
    ["정민호", null, "9090"],
    ["최예린", "98", "1234"],
    ["한지우", "95", "3141"],
  ];
  return rows.map(([name, cohort, phoneLast4], index) => ({
    // Same ids as the 조 편성 seed (groupStore), so the 조별 view joins them (#288).
    participantId: `00000000-0000-4000-8000-0000000004${String(index).padStart(2, "0")}`,
    name,
    cohort,
    phoneLast4,
    submitted: true,
  }));
}

function participantFromCode(eventId: string, code: string): string | null {
  if (!code.startsWith(QR_PREFIX)) return null;
  const bytes = fromBase64url(code.slice(QR_PREFIX.length));
  if (!bytes || bytes.length !== 32) return null;
  const participantId = uuidString(bytes.slice(0, 16));
  if (!participantsOf(eventId).some((item) => item.participantId === participantId)) return null;
  const expected = mockTag(eventId, participantId);
  return expected.every((byte, index) => byte === bytes[16 + index]) ? participantId : null;
}

/** FNV-1a over the server's signing input, stretched to 16 bytes. Not a signature; mock only. */
function mockTag(eventId: string, participantId: string): Uint8Array {
  return hashTag(`checkin|1|${eventId}|${participantId}|0`);
}

function hashTag(text: string): Uint8Array {
  const input = new TextEncoder().encode(text);
  const out = new Uint8Array(16);
  for (let block = 0; block < 4; block += 1) {
    let hash = 0x811c9dc5 ^ block;
    for (const byte of input) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
    out.set([hash >>> 24, (hash >>> 16) & 0xff, (hash >>> 8) & 0xff, hash & 0xff], block * 4);
  }
  return out;
}

function uuidBytes(uuid: string): Uint8Array {
  const hex = uuid.replace(/-/g, "");
  return Uint8Array.from({ length: 16 }, (_, index) => parseInt(hex.slice(index * 2, index * 2 + 2), 16));
}

function uuidString(bytes: Uint8Array): string {
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/** 귀가 (#964): the departure part of a roster item. The mock only knows recorded departures, not 귀가 예정. */
function rosterDeparture(eventId: string, participantId: string) {
  if (currentRow(eventId, participantId)?.status !== "CHECKED_IN") return null;
  const row = departuresOf(eventId).find((item) => item.participantId === participantId);
  if (row?.status !== "DEPARTED") return null;
  return {
    status: "DEPARTED",
    slot: null,
    departureId: row.departureId,
    method: row.method,
    departedAt: row.departedAt,
    departedByDisplayName: displayName(row.departedBy),
    pickedUpBy: row.pickedUpBy,
  };
}

function departuresOf(eventId: string): DepartureRow[] {
  let list = departures.get(eventId);
  if (!list) departures.set(eventId, (list = []));
  return list;
}

/** Departure log count of one participant, added to `updates.checkIn` (a 귀가 or its cancel reloads the QR card). */
export function departureLogCount(eventId: string, participantId: string): number {
  return departureKeysOf(eventId).filter((item) => item.participantId === participantId).length;
}

function departureKeysOf(eventId: string) {
  let list = departureKeys.get(eventId);
  if (!list) departureKeys.set(eventId, (list = []));
  return list;
}

function departureBody(row: DepartureRow) {
  return {
    departureId: row.departureId,
    participantId: row.participantId,
    status: row.status,
    method: row.method,
    departedAt: row.departedAt,
    departedByUserId: row.departedBy,
    departedByDisplayName: displayName(row.departedBy),
    cancelledAt: row.cancelledAt,
    cancelledByUserId: null,
    cancelledByDisplayName: null,
    cancelReason: row.cancelReason,
    pickedUpBy: row.pickedUpBy,
  };
}

/** Shaped like DepartureService (#964): the arrival's gates and target, then a current arrival is required. */
export function depart(eventId: string, actorId: string, key: string | null, body: unknown) {
  const gate = writeGate(eventId, actorId, key);
  if (gate) return gate;
  const record = isRecord(body) ? body : null;
  const mode = record?.mode;
  if (mode !== "MANUAL" && mode !== "QR") return field("mode");
  if (mode === "QR" && (typeof record?.code !== "string" || record.code.length === 0)) return field("code");
  if (mode === "MANUAL" && (typeof record?.participantId !== "string" || !UUID.test(record.participantId))) {
    return field("participantId");
  }
  // 데려간 사람 (#1229): optional, trimmed, blank as none, at most 50 characters.
  const rawPickup = record?.pickedUpBy;
  if (rawPickup !== undefined && rawPickup !== null && typeof rawPickup !== "string") return field("pickedUpBy");
  const pickedUpBy = typeof rawPickup === "string" && rawPickup.trim() ? rawPickup.trim() : null;
  if (pickedUpBy !== null && [...pickedUpBy].length > MAX_PICKED_UP_BY) return field("pickedUpBy");
  const state = stateGate(eventId);
  if (state) return state;
  const participantId = mode === "QR" ? participantFromCode(eventId, record!.code as string) : (record!.participantId as string);
  const target = participantId ? participantsOf(eventId).find((item) => item.participantId === participantId) : undefined;
  if (!target) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const participant = { participantId: target.participantId, name: target.name, cohort: target.cohort };
  const used = departureKeysOf(eventId).find((item) => item.key === key);
  const existing = departuresOf(eventId).find((item) => item.participantId === target.participantId);
  if (used) {
    if (used.participantId !== target.participantId || used.action !== "DEPARTED") return { status: 409, code: "CONFLICT" };
    return { result: "DEPARTED", participant, departure: departureBody(existing!) };
  }
  if (!target.submitted) return { status: 409, code: "INVALID_STATE_TRANSITION", reason: "APPLICATION_NOT_SUBMITTED" };
  if (existing?.status === "DEPARTED") return { result: "ALREADY_DEPARTED", participant, departure: departureBody(existing) };
  if (currentRow(eventId, target.participantId)?.status !== "CHECKED_IN") {
    return { status: 409, code: "INVALID_STATE_TRANSITION", reason: "NOT_CHECKED_IN" };
  }
  const now = new Date().toISOString();
  const row: DepartureRow = existing ?? {
    departureId: crypto.randomUUID(),
    participantId: target.participantId,
    status: "DEPARTED",
    method: mode,
    departedAt: now,
    departedBy: actorId,
    cancelledAt: null,
    cancelReason: null,
    pickedUpBy,
  };
  Object.assign(row, {
    status: "DEPARTED",
    method: mode,
    departedAt: now,
    departedBy: actorId,
    cancelledAt: null,
    cancelReason: null,
    pickedUpBy,
  });
  if (!existing) departuresOf(eventId).push(row);
  departureKeysOf(eventId).push({ key: key!, participantId: target.participantId, action: "DEPARTED" });
  return { result: "DEPARTED", participant, departure: departureBody(row) };
}

export function cancelDeparture(eventId: string, departureId: string, actorId: string, key: string | null, body: unknown) {
  const gate = writeGate(eventId, actorId, key);
  if (gate) return gate;
  const record = isRecord(body) ? body : {};
  const reason = typeof record.reason === "string" && record.reason.trim().length > 0 ? record.reason.trim() : null;
  if (reason !== null && [...reason].length > MAX_REASON) return field("reason");
  const state = stateGate(eventId);
  if (state) return state;
  const row = departuresOf(eventId).find((item) => item.departureId === departureId);
  if (!row) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const used = departureKeysOf(eventId).find((item) => item.key === key);
  if (used) {
    if (used.participantId !== row.participantId || used.action !== "CANCELLED") return { status: 409, code: "CONFLICT" };
    return { result: "CANCELLED", departure: departureBody(row) };
  }
  if (row.status === "CANCELLED") return { result: "ALREADY_CANCELLED", departure: departureBody(row) };
  Object.assign(row, { status: "CANCELLED", cancelledAt: new Date().toISOString(), cancelReason: reason });
  departureKeysOf(eventId).push({ key: key!, participantId: row.participantId, action: "CANCELLED" });
  return { result: "CANCELLED", departure: departureBody(row) };
}
