import { DEFAULT_TIME_ZONE, isLocalTime, offsetMinutes } from "./eventTimeZone";
import { clockOf, DAY_MINUTES, minutesOf } from "./timetable";

/**
 * 해외 행사의 한국 일정 (#1411). An item of an event abroad that happens in Korea (공항 집합, 인천 출발·
 * 도착) keeps Korea's clock, as a plane ticket does, and says so with "한국 시간". A move on a day
 * that crosses the border also shows the other country's clock, so the arrival reads in both.
 */
type ZonedItem = { koreaTime: boolean; startsAt: string | null; category: string; day: number };

const clockFormats = new Map<string, Intl.DateTimeFormat>();

/** "HH:mm" of an ISO instant in the zone. */
export function clockIn(iso: string, timeZone: string): string {
  let format = clockFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    clockFormats.set(timeZone, format);
  }
  return format.format(new Date(iso));
}

/** Days that hold a Korea-time item: the days the trip crosses the border. */
export function koreaDays(items: readonly { koreaTime: boolean; day: number }[]): ReadonlySet<number> {
  return new Set(items.filter((item) => item.koreaTime).map((item) => item.day));
}

const dateFormats = new Map<string, Intl.DateTimeFormat>();

/** The calendar day an instant falls on in a zone, "2027-02-21". */
export function dateIn(iso: string, timeZone: string): string {
  let format = dateFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    dateFormats.set(timeZone, format);
  }
  return format.format(new Date(iso));
}

/**
 * The other country's clock ("한국 14:00", "현지 03:00", "한국 다음 날 01:00"), else null. A flight
 * shows both clocks at either end: every move on a border day, and every item in Korea time. A meal
 * or a worship abroad keeps one clock.
 */
export function otherClock(item: ZonedItem, timeZone: string | null | undefined, crossing: ReadonlySet<number>): string | null {
  if (!isLocalTime(timeZone) || !item.startsAt) return null;
  if (!item.koreaTime && !(item.category === "MOVE" && crossing.has(item.day))) return null;
  const own = item.koreaTime ? DEFAULT_TIME_ZONE : timeZone!;
  const other = item.koreaTime ? timeZone! : DEFAULT_TIME_ZONE;
  const ownDate = dateIn(item.startsAt, own);
  const otherDate = dateIn(item.startsAt, other);
  const shift = otherDate === ownDate ? "" : otherDate > ownDate ? "다음 날 " : "전날 ";
  return `${item.koreaTime ? "현지" : "한국"} ${shift}${clockIn(item.startsAt, other)}`;
}

type Timed = { koreaTime: boolean; startTime: string; endTime: string | null; endsNextDay: boolean };

/** Minutes Korea's clock is ahead of the event zone's around that date ("YYYY-MM-DD"): 120 in Phnom Penh. */
export function koreaGap(timeZone: string, date: string | null): number {
  if (!isLocalTime(timeZone)) return 0;
  const at = date ? Date.parse(`${date}T03:00:00Z`) : Date.now();
  return offsetMinutes(DEFAULT_TIME_ZONE, at) - offsetMinutes(timeZone, at);
}

/**
 * Where an item sits on the timetable, whose hours are the event zone's (#1411). An item in Korea time
 * moves to its local hour, so the order and the current-time line agree with the local items; `wall`
 * keeps the item as written for what the block says. A Korea time that is still the day before
 * where the event is starts the column.
 */
export function onLocalGrid<T extends Timed>(row: T, timeZone: string, date: string | null): T & { wall: T } {
  const gap = row.koreaTime ? koreaGap(timeZone, date) : 0;
  if (gap === 0) return { ...row, wall: row };
  let start = minutesOf(row.startTime) - gap;
  let end = row.endTime === null ? null : minutesOf(row.endTime) + (row.endsNextDay ? DAY_MINUTES : 0) - gap;
  if (start < 0) {
    if (end !== null) end = Math.max(end - start, 15);
    start = 0;
  }
  return { ...row, startTime: clockOf(start), endTime: end === null ? null : clockOf(end), endsNextDay: end !== null && end >= DAY_MINUTES, wall: row };
}

/** A minute on the local timetable as the item's own clock (a Korea-time item dragged there). */
export function fromLocalGrid(minute: number, koreaTime: boolean, timeZone: string, date: string | null): number {
  return koreaTime ? minute + koreaGap(timeZone, date) : minute;
}
