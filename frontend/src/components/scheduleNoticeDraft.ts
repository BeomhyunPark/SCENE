import { NOTICE_BODY_MAX } from "../api/notices";
import { getPublishedSchedule, type PublishedSchedule, type PublishedScheduleItem, type ScheduleDay, type SchedulePublishResult } from "../api/schedule";

/**
 * "공지도 올리기" (C7, DEC-081 Follow-up 2026-12-03, #572). The operator who republishes the schedule
 * gets a notice draft that lists what participants will see change. The screen reads the operator's
 * published view (every audience) right before and right after the publish and compares the two, so
 * the draft has the old and new values and leaves out 운영진·조장 items. Nothing is published or saved
 * by itself: the notice editor opens with the draft filled in.
 */
export type ScheduleNoticeDraft = { title: string; body: string };

/** What the notice editor receives through navigation state. */
export type ScheduleNoticeDraftState = { scheduleDraft: ScheduleNoticeDraft & { lead: string } };

export const SCHEDULE_NOTICE_TITLE = "일정 변경 안내";
const HEAD = "일정이 바뀌었어요.";

type Line = { day: number; startTime: string; order: number; text: string };

/** The draft, or null when nothing a participant (audience 전체) sees changed in date, time, place or title. */
export function scheduleNoticeDraft(before: PublishedSchedule, after: PublishedSchedule): ScheduleNoticeDraft | null {
  const days = after.days.length > 0 ? after.days : before.days;
  const visible = (snapshot: PublishedSchedule) =>
    new Map(snapshot.items.filter((item) => item.audience === "ALL").map((item) => [item.itemId, item]));
  const old = visible(before);
  const next = visible(after);
  const lines: Line[] = [];
  for (const item of next.values()) {
    const previous = old.get(item.itemId);
    if (!previous) {
      lines.push({ ...item, order: 1, text: `[추가] ${dayLabel(days, item.day)} ${timeText(item)} ${item.title}${item.place ? `, ${item.place}` : ""}` });
      continue;
    }
    const parts: string[] = [];
    if (previous.day !== item.day) parts.push(`날짜 ${dayLabel(days, previous.day)} → ${dayLabel(days, item.day)}`);
    if (timeText(previous) !== timeText(item)) parts.push(`시각 ${timeText(previous)} → ${timeText(item)}`);
    if (previous.place !== item.place) parts.push(`장소 ${previous.place ?? "없음"} → ${item.place ?? "없음"}`);
    if (previous.title !== item.title) parts.push(`제목 ${previous.title} → ${item.title}`);
    if (parts.length === 0) continue;
    const when = previous.day === item.day ? `${dayLabel(days, item.day)} ` : "";
    lines.push({ ...item, order: 0, text: `[변경] ${when}${item.title}: ${parts.join(", ")}` });
  }
  for (const item of old.values()) {
    if (next.has(item.itemId)) continue;
    lines.push({ ...item, order: 2, text: `[취소] ${dayLabel(days, item.day)} ${timeText(item)} ${item.title}` });
  }
  if (lines.length === 0) return null;
  lines.sort((a, b) => a.day - b.day || a.startTime.localeCompare(b.startTime) || a.order - b.order);
  return { title: SCHEDULE_NOTICE_TITLE, body: fit(lines.map((line) => `· ${line.text}`)) };
}

/** Keeps the body within the notice limit, ending with "외 N건" when lines are cut. */
function fit(lines: string[]): string {
  const head = `${HEAD}\n\n`;
  const whole = head + lines.join("\n");
  if (whole.length <= NOTICE_BODY_MAX) return whole;
  const kept: string[] = [];
  let length = head.length;
  for (const line of lines) {
    const rest = lines.length - kept.length - 1;
    const tail = rest > 0 ? `\n· 외 ${rest}건`.length : 0;
    if (length + line.length + 1 + tail > NOTICE_BODY_MAX) break;
    kept.push(line);
    length += line.length + 1;
  }
  return `${head}${kept.join("\n")}\n· 외 ${lines.length - kept.length}건`;
}

function dayLabel(days: ScheduleDay[], day: number): string {
  return days.find((entry) => entry.day === day)?.dayLabel ?? `${day}일차`;
}

function timeText(item: Pick<PublishedScheduleItem, "startTime" | "endTime" | "endsNextDay">): string {
  if (!item.endTime) return item.startTime;
  return `${item.startTime}–${item.endTime}${item.endsNextDay ? " (다음 날)" : ""}`;
}

/** The published view before publishing, or null when it could not be read (the publish still goes ahead). */
export function readBeforePublish(eventId: string): Promise<PublishedSchedule | null> {
  return getPublishedSchedule(eventId).catch(() => null);
}

export type DraftOutcome = { kind: "draft"; draft: ScheduleNoticeDraft } | { kind: "none" } | { kind: "failed" };

/** After a publish: read the new published view and compare. */
export async function draftAfterPublish(eventId: string, before: PublishedSchedule | null, result: SchedulePublishResult): Promise<DraftOutcome> {
  if (result.result !== "PUBLISHED") return { kind: "none" };
  if (!before) return { kind: "failed" };
  try {
    const after = await getPublishedSchedule(eventId);
    const draft = scheduleNoticeDraft(before, after);
    return draft ? { kind: "draft", draft } : { kind: "none" };
  } catch {
    return { kind: "failed" };
  }
}

/** The publish report with what happened to the notice when no notice editor opens. */
export function withDraftOutcome(report: string, outcome: DraftOutcome): string {
  if (outcome.kind === "failed") return addSentence(report, "공지 초안을 만들지 못했어요. 공지에서 직접 써 주세요.");
  if (outcome.kind === "none") return addSentence(report, "참가자에게 알릴 변경이 없어 공지는 만들지 않았어요.");
  return report;
}

/** "공개했어요. 추가 1 · … · 알림 10명" + "공지는 …" with a full stop between. */
export function addSentence(text: string, sentence: string): string {
  return `${text.replace(/[.\s]+$/, "")}. ${sentence}`;
}
