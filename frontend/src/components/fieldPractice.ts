import {
  isFamilyQr,
  type BatchCheckInItem,
  type CheckIn,
  type CheckInDateBlock,
  type CheckInMethod,
  type CheckInResult,
  type RosterItem,
} from "../api/checkIns";
import type { DeskRoom } from "../api/deskRoom";
import { ApiError } from "../api/errors";
import type { LifecycleStatus } from "../api/events";
import type { ActionDelivery, CheckInAction } from "./useCheckInQueue";

/**
 * 접수 연습 (DEC-192): pretend participants for the desk volunteers to check in before the event. Everything
 * lives in this browser's memory: no request, no storage, so it can never reach the real check-ins, the
 * counts or a notification. The QR values are fixed, so one device shows them and any other device in
 * practice reads them; the real desk's server does not know them and answers "이 행사의 QR이 아니에요".
 */
export type PracticePerson = {
  id: string;
  name: string;
  phoneLast4: string;
  group: string | null;
  room: DeskRoom | null;
  withdrawn?: boolean;
};

/** Only while the real desk is not open yet: once it takes check-ins, nobody can be left on the practice by mistake. */
export function practiceOpen(status: LifecycleStatus, dateBlock: CheckInDateBlock | null): boolean {
  return status === "DRAFT" || (status === "ACTIVE" && (dateBlock === "BEFORE_START_DATE" || dateBlock === "NO_START_DATE"));
}

const BON = "본관 3층";

export const PRACTICE_PEOPLE: readonly PracticePerson[] = [
  { id: "p1", name: "김하늘", phoneLast4: "1024", group: "1조", room: { name: "301호", locationNote: BON } },
  { id: "p2", name: "이바다", phoneLast4: "3307", group: "2조", room: { name: "302호", locationNote: BON } },
  { id: "p3", name: "박구름", phoneLast4: "5518", group: "1조", room: { name: "301호", locationNote: BON } },
  { id: "p4", name: "최나무", phoneLast4: "7742", group: null, room: null, withdrawn: true },
  { id: "p5", name: "정새벽", phoneLast4: "6090", group: "3조", room: { name: "305호", locationNote: BON } },
  { id: "p6", name: "정노을", phoneLast4: "6090", group: "3조", room: { name: "305호", locationNote: BON } },
  { id: "p7", name: "한이슬", phoneLast4: "2816", group: null, room: { name: "303호", locationNote: BON } },
];

/** Who walks up to the desk, in order. No `code`: the phone is off, so the desk finds them by name. */
export type PracticeVisitor = { ids: readonly string[]; code: string | null };

export const PRACTICE_VISITORS: readonly PracticeVisitor[] = [
  { ids: ["p1"], code: "SCENE-CI1.practice-p1" },
  { ids: ["p2"], code: null },
  { ids: ["p3"], code: "SCENE-CI1.practice-p3" },
  { ids: ["p5", "p6"], code: "SCENE-CF1.practice-p5-p6" },
  { ids: ["p4"], code: "SCENE-CI1.practice-p4" },
  { ids: ["p7"], code: "SCENE-CI1.practice-p7" },
];

/** One check-in per person; a cancelled one keeps its row, as on the server. */
export type PracticeRecords = ReadonlyMap<string, CheckIn>;

/** What the event uses, so the practice says no 조 or 방 the real desk would not. */
export type PracticeShows = { groups: boolean; rooms: boolean };

/** `reason` of a QR that is not one of the practice's, such as a real participant's. */
export const NOT_PRACTICE = "NOT_PRACTICE";

export function practiceRoster(records: PracticeRecords, shows: PracticeShows): RosterItem[] {
  return PRACTICE_PEOPLE.filter((person) => !person.withdrawn).map((person) => ({
    participantId: person.id,
    applicationId: null,
    name: person.name,
    cohort: null,
    room: shows.rooms ? person.room : null,
    lodging: null,
    phoneLast4: person.phoneLast4,
    checkIn: records.get(person.id) ?? null,
    arrival: null,
    departure: null,
    allergy: null,
    guardian: null,
  }));
}

/** The desk's answer to one action, with the records after it. Same results as the server's (DEC-071, DEC-135). */
export function practise(
  records: PracticeRecords,
  action: CheckInAction,
  by: string | null,
  shows: PracticeShows,
  at = new Date().toISOString(),
): { records: PracticeRecords; delivery: ActionDelivery } {
  const key = "practice";
  const next = new Map(records);
  const refused = (error: ApiError) => ({ records, delivery: { kind: "refused" as const, error, key } });

  function arrive(person: PracticePerson, method: CheckInMethod): CheckInResult {
    const before = next.get(person.id);
    const already = before?.status === "CHECKED_IN";
    const checkIn: CheckIn = already
      ? before
      : {
          checkInId: `practice-${person.id}`,
          participantId: person.id,
          status: "CHECKED_IN",
          method,
          checkedInAt: at,
          checkedInByUserId: null,
          checkedInByDisplayName: by,
          cancelledAt: null,
          cancelledByUserId: null,
          cancelledByDisplayName: null,
          cancelReason: null,
        };
    next.set(person.id, checkIn);
    return {
      result: already ? "ALREADY_CHECKED_IN" : "CHECKED_IN",
      participant: { participantId: person.id, name: person.name, cohort: null },
      checkIn,
      room: shows.rooms ? person.room : null,
      lodging: null,
    };
  }

  if (action.kind === "cancel") {
    const before = next.get(action.participantId);
    if (!before) return refused(new ApiError({ status: 404, code: "RESOURCE_NOT_FOUND" }));
    const checkIn: CheckIn = { ...before, status: "CANCELLED", cancelledAt: at, cancelReason: action.reason.trim() || null };
    next.set(action.participantId, checkIn);
    return { records: next, delivery: { kind: "done", value: { result: "CANCELLED", checkIn }, key } };
  }

  const people = targets(action);
  if (people.length === 0) {
    return refused(new ApiError({ status: 409, code: "INVALID_STATE_TRANSITION", extensions: { reason: NOT_PRACTICE } }));
  }
  const method: CheckInMethod = "mode" in action && action.mode === "QR" ? "QR" : "MANUAL";
  if (action.kind === "check-in-batch") {
    const items: BatchCheckInItem[] = people.map((person) => arrive(person, method));
    return { records: next, delivery: { kind: "done", value: { items }, key } };
  }
  if (people[0].withdrawn) {
    return refused(
      new ApiError({ status: 409, code: "INVALID_STATE_TRANSITION", extensions: { reason: "APPLICATION_NOT_SUBMITTED" } }),
    );
  }
  const value = arrive(people[0], method);
  return { records: next, delivery: { kind: "done", value, key } };
}

export function practicePerson(id: string): PracticePerson {
  return PRACTICE_PEOPLE.find((person) => person.id === id)!;
}

function targets(action: CheckInAction): PracticePerson[] {
  if (action.kind === "check-in" && action.mode === "MANUAL") return [practicePerson(action.participantId)];
  if ((action.kind === "check-in" || action.kind === "check-in-batch") && action.mode === "QR") {
    const visitor = PRACTICE_VISITORS.find((item) => item.code === action.code);
    return visitor && isFamilyQr(action.code) === (action.kind === "check-in-batch") ? visitor.ids.map(practicePerson) : [];
  }
  return [];
}
