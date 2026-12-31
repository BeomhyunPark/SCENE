import { apartDateRange, apartKoreanDates } from "./eventDays";

export function formatSceneDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  if (!year || !month || !day) return "";
  return `${year}. ${Number(month)}. ${Number(day)}`;
}

export function formatKoreanDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  if (!year || !month || !day) return "";
  return `${year}년 ${Number(month)}월 ${Number(day)}일`;
}

/** "2027년 1월 22일 – 24일", "2027년 1월 30일 – 2월 2일": the end says only what differs from the start. */
function koreanDateRange(startDate?: string | null, endDate?: string | null): string {
  if (!startDate || !endDate || startDate === endDate) return formatKoreanDate(startDate || endDate || "");
  const start = startDate.split("-");
  const end = endDate.split("-");
  const full = formatKoreanDate(endDate);
  const till = start[0] !== end[0] ? full : full.split(" ").slice(start[1] !== end[1] ? 1 : 2).join(" ");
  return `${formatKoreanDate(startDate)} – ${till}`;
}

export function eventContext(event: {
  startDate?: string | null;
  endDate?: string | null;
  place?: string | null;
  /** 띄엄띄엄 날짜 (#1324). */
  dates?: string[] | null;
}): string {
  const when = event.dates?.length ? apartKoreanDates(event.dates) : koreanDateRange(event.startDate, event.endDate);
  return [when, event.place ?? ""].filter((part) => part.length > 0).join(" · ");
}

/**
 * Short date range for list rows, as Figma S13 writes it: "2026. 11. 7–8", "2027. 1. 30 – 2. 2",
 * "2026. 12. 30 – 2027. 1. 2". One date alone is "2026. 12. 24". Empty without dates.
 */
export function eventDateRange(event: { startDate?: string | null; endDate?: string | null; dates?: string[] | null }): string {
  if (event.dates?.length) return apartDateRange(event.dates);
  const start = event.startDate ? event.startDate.split("-").map(Number) : null;
  const end = event.endDate ? event.endDate.split("-").map(Number) : null;
  const full = (parts: number[]) => (parts.length === 3 && parts.every(Number.isFinite) ? `${parts[0]}. ${parts[1]}. ${parts[2]}` : "");
  if (!start || !end) return full(start ?? end ?? []);
  if (start.join() === end.join()) return full(start);
  if (start[0] !== end[0]) return `${full(start)} – ${full(end)}`;
  if (start[1] !== end[1]) return `${full(start)} – ${end[1]}. ${end[2]}`;
  return `${full(start)}–${end[2]}`;
}

/** Badge tone for a lifecycle status: live green, preparing brand teal as on 행사 홈, ended and archived quiet. */
export function lifecycleTone(status: string): "success" | "brand" | "neutral" {
  if (status === "ACTIVE") return "success";
  if (status === "DRAFT") return "brand";
  return "neutral";
}

/** Ended and archived events sit apart at the end of the list (#610). */
export function lifecycleClosed(status: string): boolean {
  return status === "ENDED" || status === "ARCHIVED";
}

export function lifecycleLabel(status: string): string {
  if (status === "DRAFT") return "준비 중";
  if (status === "ACTIVE") return "진행 중";
  if (status === "ENDED") return "종료";
  if (status === "ARCHIVED") return "보관";
  return status;
}

const submittedFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Submit time in Korea time, like "2026. 10. 8. 12:00". Empty when the value is not a time. */
export function formatSubmittedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(submittedFormat.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}. ${Number(parts.month)}. ${Number(parts.day)}. ${parts.hour}:${parts.minute}`;
}

/** Fallback when the list item has no NAME answer. */
export function applicantName(name: string | null): string {
  return name && name.trim().length > 0 ? name : "이름 없음";
}

/** Operator role as shown on invitation and member screens. */
export function operatorRoleLabel(role: string): string {
  if (role === "OWNER") return "Owner";
  if (role === "MANAGER") return "Manager";
  if (role === "STAFF") return "Staff";
  return role;
}

/** Space (organization) role on the settings member list and space invitations (DEC-076). */
export function spaceRoleLabel(role: string): string {
  if (role === "OWNER") return "대표 관리자";
  if (role === "ADMIN") return "관리자";
  if (role === "MEMBER") return "멤버";
  return role;
}

const publishedFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * Publish time in Korea time, like "12월 20일 18:00" (Figma 667:75536, participant 내 조). Empty when the value is not a time.
 * With `now`, a time from another year gets its year, like "2025년 12월 20일 18:00" (기록·체크인 기록, #656).
 */
export function formatPublishedAt(iso: string, now?: Date): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(publishedFormat.formatToParts(date).map((part) => [part.type, part.value]));
  const thisYear = now ? publishedFormat.formatToParts(now).find((part) => part.type === "year")?.value : parts.year;
  const year = parts.year === thisYear ? "" : `${parts.year}년 `;
  return `${year}${Number(parts.month)}월 ${Number(parts.day)}일 ${parts.hour}:${parts.minute}`;
}

const clockFormat = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** When a live screen last read, like "00:02 기준" (현장 운영·식수 현황, #656). */
export function readAtLabel(at: number): string {
  return `${clockFormat.format(new Date(at))} 기준`;
}

const DAY = 86_400_000;

/**
 * Whole days until a trashed event is purged (#888), counted from `now` or from its deletion if that
 * came later: an event trashed after the list opened reads the full 30 days, like the delete dialog.
 */
export function trashDaysLeft(item: { deletedAt: string; purgeAt: string }, now: number): number {
  const from = Math.max(now, Date.parse(item.deletedAt));
  return Math.max(1, Math.ceil((Date.parse(item.purgeAt) - from) / DAY));
}
