import type { SelectOption } from "./Select";

/**
 * Each event's time zone (DEC-131, #1227). The server stores an IANA id on the event and computes
 * every event time in it; the screens read the same id from the event detail or the schedule so
 * "지금", "오늘" and the registration period agree with the server. Seoul is the default, and every
 * event that never chose one is in Seoul.
 */
export const DEFAULT_TIME_ZONE = "Asia/Seoul";

/** Where Korean churches go, labelled in Korean. Seoul first, then roughly east to west. */
export const TIME_ZONES: readonly { id: string; label: string }[] = [
  { id: "Asia/Seoul", label: "한국 (서울)" },
  { id: "Asia/Tokyo", label: "일본" },
  { id: "Asia/Shanghai", label: "중국" },
  { id: "Asia/Taipei", label: "대만" },
  { id: "Asia/Hong_Kong", label: "홍콩" },
  { id: "Asia/Manila", label: "필리핀" },
  { id: "Asia/Ho_Chi_Minh", label: "베트남" },
  { id: "Asia/Bangkok", label: "태국" },
  { id: "Asia/Phnom_Penh", label: "캄보디아" },
  { id: "Asia/Vientiane", label: "라오스" },
  { id: "Asia/Yangon", label: "미얀마" },
  { id: "Asia/Kuala_Lumpur", label: "말레이시아" },
  { id: "Asia/Singapore", label: "싱가포르" },
  { id: "Asia/Jakarta", label: "인도네시아 (자카르타)" },
  { id: "Asia/Makassar", label: "인도네시아 (발리)" },
  { id: "Asia/Ulaanbaatar", label: "몽골" },
  { id: "Asia/Dhaka", label: "방글라데시" },
  { id: "Asia/Kathmandu", label: "네팔" },
  { id: "Asia/Kolkata", label: "인도" },
  { id: "Asia/Colombo", label: "스리랑카" },
  { id: "Asia/Almaty", label: "카자흐스탄 (알마티)" },
  { id: "Asia/Bishkek", label: "키르기스스탄" },
  { id: "Asia/Tashkent", label: "우즈베키스탄" },
  { id: "Europe/Istanbul", label: "튀르키예" },
  { id: "Africa/Nairobi", label: "케냐" },
  { id: "Africa/Kampala", label: "우간다" },
  { id: "Africa/Dar_es_Salaam", label: "탄자니아" },
  { id: "Europe/Berlin", label: "독일" },
  { id: "Europe/London", label: "영국" },
  { id: "Pacific/Guam", label: "괌" },
  { id: "Pacific/Saipan", label: "사이판" },
  { id: "Australia/Sydney", label: "호주 (시드니)" },
  { id: "Pacific/Auckland", label: "뉴질랜드" },
  { id: "Pacific/Honolulu", label: "하와이" },
  { id: "America/Los_Angeles", label: "미국 서부" },
  { id: "America/Chicago", label: "미국 중부" },
  { id: "America/New_York", label: "미국 동부" },
];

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

/** "캄보디아 · UTC+7". A zone outside the list shows its id. */
export function timeZoneLabel(timeZone: string, atMs: number = Date.now()): string {
  const known = TIME_ZONES.find((zone) => zone.id === timeZone);
  return `${known?.label ?? timeZone} · ${utcOffsetLabel(timeZone, atMs)}`;
}

/**
 * The select's options, offsets as of `atMs` (the event's first day, so summer time abroad shows
 * as it will be). A stored zone outside the list stays selectable.
 */
export function timeZoneOptions(current: string, atMs: number = Date.now()): SelectOption[] {
  const options = TIME_ZONES.map((zone) => ({ value: zone.id, label: timeZoneLabel(zone.id, atMs) }));
  if (current && !TIME_ZONES.some((zone) => zone.id === current)) {
    options.push({ value: current, label: timeZoneLabel(current, atMs) });
  }
  return options;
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
