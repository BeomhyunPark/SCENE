/**
 * Registration period times (DEC-095). The server stores and decides; these only show and read
 * the two times in Korea time, so the screen and the server never disagree on what "now" is.
 */

const ZONE = "Asia/Seoul";

const parts = new Intl.DateTimeFormat("ko-KR", {
  timeZone: ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function seoulParts(date: Date): Record<string, string> {
  return Object.fromEntries(parts.formatToParts(date).map((part) => [part.type, part.value]));
}

/**
 * "12월 15일 (화) 오전 9:00". Midnight reads as the night before, "1월 31일 (일) 밤 12:00",
 * which is how people say a deadline. Empty when the value is not a time.
 */
export function formatPeriodTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  let at = seoulParts(date);
  let hour = Number(at.hour);
  const minute = at.minute;
  if (hour === 0 && minute === "00") {
    at = seoulParts(new Date(date.getTime() - 60_000));
    return `${Number(at.month)}월 ${Number(at.day)}일 (${at.weekday}) 밤 12:00`;
  }
  const noon = hour >= 12 ? "오후" : "오전";
  hour = hour % 12 === 0 ? 12 : hour % 12;
  return `${Number(at.month)}월 ${Number(at.day)}일 (${at.weekday}) ${noon} ${hour}:${minute}`;
}

/** A `+09:00` time as a `datetime-local` value ("2026-12-15T09:00"). Empty for null. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const at = seoulParts(date);
  return `${at.year}-${at.month}-${at.day}T${at.hour}:${at.minute}`;
}

/** A `datetime-local` value read as Korea time, or null when empty. */
export function fromLocalInput(value: string): string | null {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? `${value}:00+09:00` : null;
}

/**
 * Whether the event's last day is over in Korea time (DEC-109): from midnight after `endDate` the
 * server takes no applications and no edits, even while the event is still running.
 */
export function pastEndDate(endDate: string | null | undefined, now: Date = new Date()): boolean {
  if (!endDate) return false;
  const at = seoulParts(now);
  return `${at.year}-${at.month}-${at.day}` > endDate;
}

/** One line for the period: both times, or "…부터" / "…까지" when only one is set. */
export function periodSummary(opensAt: string | null, closesAt: string | null): string {
  if (opensAt && closesAt) return `${formatPeriodTime(opensAt)} – ${formatPeriodTime(closesAt)}`;
  if (opensAt) return `${formatPeriodTime(opensAt)}부터`;
  if (closesAt) return `${formatPeriodTime(closesAt)}까지`;
  return "정하지 않음";
}
