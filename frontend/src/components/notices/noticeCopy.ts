import type { NoticeAudienceType, NoticePicks, NoticeReads, NoticeStatus } from "../../api/notices";

const AUDIENCE_LABEL: Record<NoticeAudienceType, string> = {
  EVERYONE: "전체",
  ALL: "참가자",
  LEADERS: `조장`,
  STAFF: "운영진",
  LEADERS_STAFF: `조장·운영진`,
  PICKED: "",
};

/** "3호차", "2조·5조·운영진", "참가자": who a notice is for, in one phrase. */
export function audienceLabel(notice: { audience: NoticeAudienceType; picks: NoticePicks }): string {
  return [...notice.picks.items.map((one) => one.name), notice.picks.unpaid ? "회비 안 낸 사람" : "", AUDIENCE_LABEL[notice.audience]]
    .filter(Boolean)
    .join("·");
}

export const STATUS_LABEL: Record<NoticeStatus, string> = {
  DRAFT: "초안",
  PUBLISHED: "발행",
  ARCHIVED: "보관",
};

const stampFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const clockFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "11월 20일 12:30" in Korea time. */
export function noticeStamp(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(stampFormat.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.month}월 ${parts.day}일 ${parts.hour}:${parts.minute}`;
}

/** "HH:mm" in Korea time, for "수정됨 HH:mm". */
export function noticeClock(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(clockFormat.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.hour}:${parts.minute}`;
}

export function notifiedCopy(count: number): string {
  return count > 0 ? `${count.toLocaleString("ko-KR")}명에게 알렸어요.` : "알림을 받을 사람이 아직 없어요.";
}

export const PIN_LIMIT_COPY = "고정은 3개까지예요. 다른 고정을 풀어 주세요.";

export function noticesHref(eventId: string, ...rest: string[]): string {
  return [`/events/${eventId}/notices`, ...rest].join("/");
}

/**
 * 공유 문구 (D5, notice-contract "공유 문구 복사"): what an operator pastes into the group chat after
 * publishing. Title, body and the event's one short address (#555), built here and never stored. Only
 * for a published notice participants can read (ALL, LEADERS); a STAFF notice has none.
 */
export function noticeShareText(notice: { title: string; body: string }, address: string): string {
  return [notice.title.trim(), notice.body.trim(), address].filter(Boolean).join("\n\n");
}

export function noticeShareable(notice: { status: NoticeStatus; audience: NoticeAudienceType }): boolean {
  return notice.status === "PUBLISHED" && notice.audience !== "STAFF";
}

/** D6: the one number on a published notice participants see ("읽음 12/187"). No list of names. */
export function readsCopy(reads: NoticeReads | null): string | null {
  return reads ? `읽음 ${reads.read}/${reads.total}` : null;
}
