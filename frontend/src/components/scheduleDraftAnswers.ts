import type { EventDetail } from "../api/events";
import type { EventWords } from "../api/eventWords";
import type { DraftAnswers, DraftPace } from "../api/schedulePaste";
import type { ScheduleDay } from "../api/schedule";
import { DEFAULT_TIME_ZONE, eventTimeZone, isLocalTime, offsetMinutes, wallTimeToIso } from "./eventTimeZone";

/**
 * What "새로 짜기" asks before drafting (DEC-149 Follow-up). Every question may be left alone. An event
 * abroad is asked its two flights, any other event when people meet and when it ends.
 */
export type AnswerForm = { startTime: string; endTime: string; include: string[]; own: string[]; pace: DraftPace };

export const NO_ANSWERS: AnswerForm = { startTime: "", endTime: "", include: [], own: [], pace: "NORMAL" };

export const INCLUDE_LENGTH_MAX = 30;
export const INCLUDE_MAX = 20;

export const PACES: { value: DraftPace; label: string }[] = [
  { value: "RELAXED", label: "여유 있게" },
  { value: "NORMAL", label: "보통" },
  { value: "FULL", label: "알차게" },
];

/** What most churches call the same thing, in the event's own words; anything else is "직접 추가". */
export function commonItems(event: Pick<EventDetail, "timeZone">, words: EventWords, dayCount: number): string[] {
  const meeting = words.keys.meeting === "MEETING" ? "전체 모임" : words.meeting;
  const items = [meeting, `${words.group} 모임`];
  if (isLocalTime(eventTimeZone(event))) items.push("봉사", "관광");
  else items.push("특강", "레크리에이션");
  if (dayCount > 1) items.push("자유 시간");
  return items;
}

/** The body's `answers`: only what was answered, undefined when nothing was. */
export function answersOf(form: AnswerForm): DraftAnswers | undefined {
  const answers: DraftAnswers = {};
  if (form.startTime) answers.startTime = form.startTime;
  if (form.endTime) answers.endTime = form.endTime;
  if (form.include.length > 0) answers.include = form.include;
  if (form.pace !== "NORMAL") answers.pace = form.pace;
  return Object.keys(answers).length > 0 ? answers : undefined;
}

/** The same moment on the other clock, "오전 3:00" or "전날 오후 11:00"; null until a whole time is in. */
export function otherClock(date: string, time: string, from: string, to: string): string | null {
  const iso = time ? wallTimeToIso(`${date}T${time}`, from) : null;
  if (!iso) return null;
  const at = Date.parse(iso);
  const there = new Date(at + offsetMinutes(to, at) * 60_000).toISOString();
  const day = there.slice(0, 10);
  const hour = Number(there.slice(11, 13));
  return `${day < date ? "전날 " : day > date ? "다음 날 " : ""}${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}:${there.slice(14, 16)}`;
}

export type TimeQuestion = { key: "startTime" | "endTime"; label: string; clock: string | null; other: { label: string; time: string | null } | null };

export function timeQuestions(event: Pick<EventDetail, "timeZone">, days: ScheduleDay[], form: AnswerForm): TimeQuestion[] {
  const zone = eventTimeZone(event);
  if (!isLocalTime(zone)) {
    return [
      { key: "startTime", label: "모이는 시간", clock: null, other: null },
      { key: "endTime", label: "마치는 시간", clock: null, other: null },
    ];
  }
  const first = days[0].date;
  const last = days[days.length - 1].date;
  return [
    { key: "startTime", label: "가는 편", clock: "한국 출발", other: { label: "현지", time: otherClock(first, form.startTime, DEFAULT_TIME_ZONE, zone) } },
    { key: "endTime", label: "오는 편", clock: "현지 출발", other: { label: "한국", time: otherClock(last, form.endTime, zone, DEFAULT_TIME_ZONE) } },
  ];
}
