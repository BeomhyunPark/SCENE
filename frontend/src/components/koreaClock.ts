import { DEFAULT_TIME_ZONE, isLocalTime } from "./eventTimeZone";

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

function dateIn(iso: string, timeZone: string): string {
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

/**
 * The clock the current-time line follows on a day (#1411): where people are now. On a border day
 * that is the zone of the latest item that has started (the first one before any has), so at 04:00
 * in Incheon the line sits at 04:00 among the Korea-time items, and after landing it moves to the
 * local clock. Any other day keeps the event zone.
 */
export function lineZone(items: readonly { koreaTime: boolean; startsAt: string | null }[], nowMs: number, timeZone: string): string {
  const timed = items
    .filter((item) => item.startsAt)
    .map((item) => ({ korea: item.koreaTime, at: Date.parse(item.startsAt!) }))
    .sort((a, b) => a.at - b.at);
  if (!timed.some((item) => item.korea)) return timeZone;
  const started = timed.filter((item) => item.at <= nowMs);
  const where = started.length > 0 ? started[started.length - 1] : timed[0];
  return where.korea ? DEFAULT_TIME_ZONE : timeZone;
}
