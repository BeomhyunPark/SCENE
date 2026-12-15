import { DEFAULT_TIME_ZONE, wallTimeToIso } from "./eventTimeZone";

/**
 * Registration period times (DEC-095). The server stores and decides; these only show and read
 * the two times in the event's zone (DEC-131, Seoul by default), so the screen and the server
 * never disagree on what "now" is.
 */

const formats = new Map<string, Intl.DateTimeFormat>();

function zoneParts(date: Date, timeZone: string): Record<string, string> {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("ko-KR", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formats.set(timeZone, format);
  }
  return Object.fromEntries(format.formatToParts(date).map((part) => [part.type, part.value]));
}

/**
 * "12월 15일 (화) 오전 9:00" in the event zone. Midnight reads as the night before, "1월 31일 (일)
 * 밤 12:00", which is how people say a deadline. Empty when the value is not a time.
 */
export function formatPeriodTime(iso: string, timeZone: string = DEFAULT_TIME_ZONE): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  let at = zoneParts(date, timeZone);
  let hour = Number(at.hour);
  const minute = at.minute;
  if (hour === 0 && minute === "00") {
    at = zoneParts(new Date(date.getTime() - 60_000), timeZone);
    return `${Number(at.month)}월 ${Number(at.day)}일 (${at.weekday}) 밤 12:00`;
  }
  const noon = hour >= 12 ? "오후" : "오전";
  hour = hour % 12 === 0 ? 12 : hour % 12;
  return `${Number(at.month)}월 ${Number(at.day)}일 (${at.weekday}) ${noon} ${hour}:${minute}`;
}

/** A time as a `datetime-local` value in the event zone ("2026-12-15T09:00"). Empty for null. */
export function toLocalInput(iso: string | null, timeZone: string = DEFAULT_TIME_ZONE): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const at = zoneParts(date, timeZone);
  return `${at.year}-${at.month}-${at.day}T${at.hour}:${at.minute}`;
}

/** A `datetime-local` value read in the event zone, with its offset, or null when empty. */
export function fromLocalInput(value: string, timeZone: string = DEFAULT_TIME_ZONE): string | null {
  return wallTimeToIso(value, timeZone);
}

/**
 * Whether the event's last day is over in its zone (DEC-109): from midnight after `endDate` the
 * server takes no applications and no edits, even while the event is still running.
 */
export function pastEndDate(
  endDate: string | null | undefined,
  now: Date = new Date(),
  timeZone: string = DEFAULT_TIME_ZONE,
): boolean {
  if (!endDate) return false;
  const at = zoneParts(now, timeZone);
  return `${at.year}-${at.month}-${at.day}` > endDate;
}

/** One line for the period: both times, or "…부터" / "…까지" when only one is set. */
export function periodSummary(
  opensAt: string | null,
  closesAt: string | null,
  timeZone: string = DEFAULT_TIME_ZONE,
): string {
  if (opensAt && closesAt) return `${formatPeriodTime(opensAt, timeZone)} – ${formatPeriodTime(closesAt, timeZone)}`;
  if (opensAt) return `${formatPeriodTime(opensAt, timeZone)}부터`;
  if (closesAt) return `${formatPeriodTime(closesAt, timeZone)}까지`;
  return "정하지 않음";
}

/**
 * The zone a server time was written in, read from its offset: the public page only has the time
 * the server sent (`opensAt` on FORM_CLOSED), already in the event's offset. A fixed-offset
 * `Etc/GMT` zone shows the same wall clock; Seoul when there is no offset.
 */
export function zoneOfOffset(iso: string): string {
  const match = /([+-])(\d{2}):(\d{2})$/.exec(iso);
  if (!match || match[3] !== "00") return DEFAULT_TIME_ZONE;
  const hours = Number(match[2]);
  if (match[1] === "+" && hours === 9) return DEFAULT_TIME_ZONE;
  if (hours === 0) return "Etc/UTC";
  // Etc/GMT signs are inverted: Etc/GMT-7 is UTC+7.
  return `Etc/GMT${match[1] === "+" ? "-" : "+"}${hours}`;
}
