import type { CheckInSummary, RosterArrival, RosterItem } from "../api/checkIns";
import { enabledFeatures } from "../api/eventFeatures";
import { eventKind } from "../api/eventKinds";
import type { EventDetail, EventType } from "../api/events";

/**
 * 현장 운영 says one of three words for a person (user decision 2026-11-26, DEC-089 Follow-up 현장 운영):
 * 도착 = checked in, whenever they signed up to come; 도착 예정 = not checked in and the server says their
 * arrival slot is still ahead (`arrival.status` COMING); 미도착 = every other person not checked in.
 * The screen does not work the slots out itself: the server's `arrival` decides 도착 예정.
 */
export type FieldState = "arrived" | "absent" | "expected";

/** Which check point the desk is on (#964, DEC-117): the arrival, or 귀가. */
export type DeskMode = "arrival" | "departure";

/**
 * 데려간 사람 (#1229, DEC-133): the 귀가 desk asks who took the person home on 성경학교·캠프, where a
 * guardian picks a child up. The server takes the value on any event (DEC-003); only the screen asks by type.
 */
export function asksPickup(type: EventType | null | undefined): boolean {
  return eventKind(type).pickup;
}

/**
 * 날마다 도착·귀가 (#1305): a 성경학교 starts with one arrival and one 귀가 a day, since children come in the
 * morning and go home in the afternoon. Only the first value: the event keeps what it was made with, and
 * 행사 설정 changes it. The server never reads the type for it (DEC-003).
 */
export function startsDaily(type: EventType | null | undefined): boolean {
  return type === "BIBLE_SCHOOL";
}

/**
 * The 도착·귀가 choice shows on a 현장 운영 event of two days or more. A 수련회 and an event without a type
 * keep one record for the whole event and never see it, unless it was already set to 날마다.
 */
export function showsCheckInChoice(event: EventDetail): boolean {
  if (!enabledFeatures(event).has("checkin")) return false;
  if (!event.startDate || !event.endDate || event.startDate === event.endDate) return false;
  return Boolean(event.checkInDaily) || (event.eventType !== null && event.eventType !== "RETREAT");
}

export function fieldState(item: RosterItem): FieldState {
  return arrivalState(item.checkIn?.status === "CHECKED_IN", item.arrival);
}

/** The same rule for anything with a check-in and the server's arrival, such as a 참가 현황 row (DEC-091). */
export function arrivalState(checkedIn: boolean, arrival: RosterArrival | null | undefined): FieldState {
  if (checkedIn) return "arrived";
  return arrival?.status === "COMING" ? "expected" : "absent";
}

/** The three words, in the chips' order: 미도착 first, it is what the desk acts on. */
export const FIELD_STATE_LABELS: readonly (readonly [FieldState, string])[] = [
  ["absent", "미도착"],
  ["expected", "도착 예정"],
  ["arrived", "도착"],
];

/** "2일차 저녁": when a 도착 예정 person comes, or null when the server does not know. */
export function expectedWhen(item: RosterItem): string | null {
  const slot = item.arrival?.slot;
  return fieldState(item) === "expected" && slot ? `${slot.day}일차 ${slot.label}` : null;
}

/** "1일차 집회까지": when an early leaver leaves, from the application; null for someone who stays or has left. */
export function leavingWhen(item: RosterItem): string | null {
  const departure = item.departure;
  if (!departure || departure.status === "DEPARTED" || !departure.slot) return null;
  return `${departure.slot.day}일차 ${departure.slot.label}까지`;
}

export type FieldCounts = { all: number; absent: number; expected: number; arrived: number };

/** The chip numbers, from the 체크인 현황 (not the search). */
export function fieldCounts(summary: CheckInSummary): FieldCounts {
  const expected = summary.arrival?.coming ?? 0;
  return {
    all: summary.total,
    absent: summary.notCheckedIn - expected,
    expected,
    arrived: summary.checkedIn,
  };
}
