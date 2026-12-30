import type { HistoryCategory, HistoryEntry } from "../api/history";
import { plain, type Say } from "../api/eventWords";

/** Filter chips, in order. `null` is 전체. */
export const HISTORY_FILTERS: readonly [HistoryCategory | null, string][] = [
  [null, "전체"],
  ["CHECKIN", "체크인"],
  ["GROUP", `조`],
  ["ROOM", "방"],
  ["PUBLICATION", "공개"],
  ["APPLICATION", "신청"],
];

export function historyCategory(value: string | null): HistoryCategory | null {
  return HISTORY_FILTERS.find(([category]) => category === value)?.[0] ?? null;
}

/** What happened, after the person's name when there is one (DEC-094 §3). */
export function historyAction(entry: HistoryEntry, t: Say = plain): string {
  const between = (none: string) => `${entry.from ?? none} → ${entry.to ?? none}`;
  const titled = (verb: string) => (entry.notice?.title ? `${verb} · ${entry.notice.title}` : verb);
  switch (entry.kind) {
    case "CHECKED_IN":
      return "체크인";
    case "CHECKIN_CANCELLED":
      return "체크인 취소";
    case "GROUP_MOVED":
      return t`조 이동 · ${between("미배정")}`;
    case "GROUP_LEADER_SET":
      return entry.to ? t`${entry.to} 조장 지정` : t`조장 지정`;
    case "GROUP_LEADER_CLEARED":
      return entry.from ? t`${entry.from} 조장 해제` : t`조장 해제`;
    case "GROUP_DEPUTY_SET":
      return entry.to ? t`${entry.to} 부조장 지정` : t`부조장 지정`;
    case "GROUP_DEPUTY_CLEARED":
      return entry.from ? t`${entry.from} 부조장 해제` : t`부조장 해제`;
    case "GROUP_DELETED":
      return t`조가 지워져 미배정`;
    case "ROOM_MOVED":
      return `방 이동 · ${between("미배정")}`;
    case "ROOM_DELETED":
      return "방이 지워져 미배정";
    case "GROUPS_PUBLISHED":
      return t`조 편성 공개`;
    case "ROOMS_PUBLISHED":
      return "숙소 배정 공개";
    case "RIDES_PUBLISHED":
      return "차량 배정 공개";
    case "SCHEDULE_PUBLISHED":
      return "일정표 공개";
    case "NOTICE_PUBLISHED":
      return titled("공지 발행");
    case "NOTICE_UPDATED":
      return titled("공지 수정");
    case "NOTICE_ARCHIVED":
      return titled("공지 보관");
    case "NOTICE_UNARCHIVED":
      return titled("공지 보관 해제");
    case "NOTICE_REMINDED":
      return titled("안 읽은 사람에게 다시 알림");
    case "EVENT_RETURNED_TO_DRAFT":
      return "준비 중으로 돌아감";
    case "EVENT_DATES_SHIFTED":
      return entry.changedFields.length === 2
        ? `행사 날짜 이동 · ${entry.changedFields.map(shortPeriod).join(" → ")}`
        : "행사 날짜 이동";
    case "APPLICATION_REVISED":
      // With the answers at hand (#1279) the row lists them below, one line a question.
      return entry.changes.length === 0 && entry.changedFields.length > 0 ? `신청 수정 · ${entry.changedFields.join(", ")}` : "신청 수정";
    case "PARTICIPANT_ADDED":
      return "직접 추가";
    case "APPLICATION_WITHDRAWN":
      return "신청 취소";
    case "APPLICATION_RESTORED":
      return "신청 되돌림";
    case "FEE_CONFIRMED":
      return "입금 확인";
    case "FEE_UNCONFIRMED":
      return "입금 확인 취소";
    default:
      return "변경";
  }
}

/** "2027-01-22~2027-01-24" as "1/22~1/24" (#916). */
function shortPeriod(period: string): string {
  const short = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
  const [start, end] = period.split("~");
  if (!start || !end) return period;
  return start === end ? short(start) : `${short(start)}~${short(end)}`;
}

/** Who did it: the operator's name, or 본인 when the participant did it themselves. */
export function historyActor(entry: HistoryEntry): string {
  if (entry.actor.type === "PARTICIPANT") return "본인";
  return entry.actor.name ?? "알 수 없는 운영자";
}

/** Where the line opens: the person's current application, the notice, or the published screen. */
export function historyHref(eventId: string, entry: HistoryEntry): string | null {
  const base = `/events/${eventId}`;
  if (entry.participant?.applicationId) return `${base}/participants/${entry.participant.applicationId}`;
  if (entry.notice) return `${base}/notices/${entry.notice.noticeId}`;
  if (entry.kind === "GROUPS_PUBLISHED") return `${base}/groups`;
  if (entry.kind === "ROOMS_PUBLISHED") return `${base}/rooms`;
  if (entry.kind === "RIDES_PUBLISHED") return `${base}/rides`;
  if (entry.kind === "SCHEDULE_PUBLISHED") return `${base}/schedule`;
  if (entry.kind === "EVENT_DATES_SHIFTED") return `${base}/settings`;
  return null;
}
