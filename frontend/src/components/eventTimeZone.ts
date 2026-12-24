import { zonePlace } from "./zonePlaces";

/**
 * Each event's time zone (DEC-131, #1227). The server stores an IANA id on the event and computes
 * every event time in it; the screens read the same id from the event detail or the schedule so
 * "지금", "오늘" and the registration period agree with the server. Seoul is the default, and every
 * event that never chose one is in Seoul.
 */
export const DEFAULT_TIME_ZONE = "Asia/Seoul";

/** The event's zone, Seoul when the event (or an older server) does not say. */
export function eventTimeZone(event: { timeZone?: string | null } | null | undefined): string {
  return event?.timeZone || DEFAULT_TIME_ZONE;
}

/** Whether the event's times are another zone's, so the screens tag them "현지 시각". */
export function isLocalTime(timeZone: string | null | undefined): boolean {
  return Boolean(timeZone) && timeZone !== DEFAULT_TIME_ZONE;
}

const partFormats = new Map<string, Intl.DateTimeFormat>();

function wallParts(timeZone: string, atMs: number): Record<string, number> {
  let format = partFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    partFormats.set(timeZone, format);
  }
  const parts: Record<string, number> = {};
  for (const part of format.formatToParts(new Date(atMs))) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return parts;
}

/** Minutes the zone is ahead of UTC at that moment (540 in Seoul, 420 in Phnom Penh, -480 in LA in winter). */
export function offsetMinutes(timeZone: string, atMs: number): number {
  const at = wallParts(timeZone, atMs);
  const asUtc = Date.UTC(at.year, at.month - 1, at.day, at.hour, at.minute, at.second);
  return Math.round((asUtc - Math.floor(atMs / 1000) * 1000) / 60_000);
}

/** "+09:00", "-08:00", "+05:45": an ISO offset. */
export function isoOffset(minutes: number): string {
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

/** "UTC+9", "UTC+5:30", "UTC−8": short enough to sit beside a country name. */
export function utcOffsetLabel(timeZone: string, atMs: number = Date.now()): string {
  const minutes = offsetMinutes(timeZone, atMs);
  const abs = Math.abs(minutes);
  const sign = minutes < 0 ? "−" : "+";
  const rest = abs % 60 === 0 ? "" : `:${String(abs % 60).padStart(2, "0")}`;
  return `UTC${sign}${Math.floor(abs / 60)}${rest}`;
}

/** "캄보디아 · UTC+7", "미국 동부·뉴욕 · UTC−5". A zone outside the place list shows its id. */
export function timeZoneLabel(timeZone: string, atMs: number = Date.now()): string {
  return `${zonePlace(timeZone)?.label ?? timeZone} · ${utcOffsetLabel(timeZone, atMs)}`;
}

/**
 * How far the zone's clock is from Korea's then: "2시간 느림", "5시간 30분 느림", "1시간 빠름",
 * "한국과 같음". Empty for a zone this browser does not know.
 */
export function koreaGapLabel(timeZone: string, atMs: number = Date.now()): string {
  let gap: number;
  try {
    gap = offsetMinutes(timeZone, atMs) - offsetMinutes(DEFAULT_TIME_ZONE, atMs);
  } catch {
    return "";
  }
  if (gap === 0) return "한국과 같음";
  const abs = Math.abs(gap);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  const amount = [hours ? `${hours}시간` : "", minutes ? `${minutes}분` : ""].filter(Boolean).join(" ");
  return `${amount} ${gap < 0 ? "느림" : "빠름"}`;
}

/**
 * A wall-clock time in the zone ("2027-03-10T09:00") as an ISO time with that zone's offset then
 * ("2027-03-10T09:00:00+07:00"). Null when the value is not such a time.
 */
export function wallTimeToIso(value: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  // The offset at the guessed instant, then once more at the corrected one (summer time edges).
  let offset = offsetMinutes(timeZone, asUtc);
  offset = offsetMinutes(timeZone, asUtc - offset * 60_000);
  return `${value}:00${isoOffset(offset)}`;
}

/** The instant 00:00 of `date` ("YYYY-MM-DD") starts in the zone. */
export function startOfDayMs(date: string, timeZone: string): number {
  const iso = wallTimeToIso(`${date}T00:00`, timeZone);
  return iso ? Date.parse(iso) : Number.NaN;
}
