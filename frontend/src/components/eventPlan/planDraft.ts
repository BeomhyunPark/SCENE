import { eventKind } from "../../api/eventKinds";
import type { CohortWord, EventWordKeys } from "../../api/eventWords";
import type { PlanForm, PlanInfo, PlanRow, PlanTask } from "../../api/eventPlan";
import type { EventType } from "../../api/events";
import type { ImportedForm } from "../../api/formImport";
import type { PasteAddItem } from "../../api/schedulePaste";
import { SCHEDULE_DESCRIPTION_MAX, SCHEDULE_PLACE_MAX, SCHEDULE_TITLE_MAX } from "../../api/schedule";
import { uncover, type PlanLabels } from "./planMask";

/** What has been read of a plan so far. */
export type PlanRead = { info: PlanInfo | null; rows: PlanRow[]; tasks: PlanTask[]; questions: number; form: PlanForm | null };

export const NOTHING_READ: PlanRead = { info: null, rows: [], tasks: [], questions: 0, form: null };

export function isEmptyRead(read: PlanRead): boolean {
  return !read.info?.name && read.rows.length === 0 && read.tasks.length === 0 && !read.form;
}

/** Puts the names and contacts back into every text of an answer. */
export function restore<T>(value: T, labels: PlanLabels): T {
  if (typeof value === "string") return uncover(value, labels) as T;
  if (Array.isArray(value)) return value.map((item) => restore<unknown>(item, labels)) as T;
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, restore<unknown>(item, labels)])) as T;
  }
  return value;
}

const DAY_MS = 86_400_000;

export function shiftDay(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** "8월 5일 목요일", "8월 5일(목)" or "8월 5일". */
export function dayWords(date: string, weekday: "long" | "short" | null): string {
  const at = new Date(`${date}T00:00:00Z`);
  const text = `${at.getUTCMonth() + 1}월 ${at.getUTCDate()}일`;
  if (!weekday) return text;
  const day = new Intl.DateTimeFormat("ko-KR", { weekday, timeZone: "UTC" }).format(at);
  return weekday === "long" ? `${text} ${day}` : `${text}(${day})`;
}

/** The plan's own first day while it is still to come; a past one is for the operator to choose. */
export function comingStart(info: PlanInfo | null, today: string): string {
  return info?.startDate && info.startDate >= today ? info.startDate : "";
}

/** The next year the same weekdays come: 52 weeks on, as often as it takes. */
export function sameWeekdays(info: PlanInfo | null, today: string): string | null {
  if (!info?.startDate || info.startDate >= today) return null;
  const weeks52 = 364;
  const passed = Math.ceil((Date.parse(today) - Date.parse(info.startDate)) / DAY_MS / weeks52);
  return shiftDay(info.startDate, passed * weeks52);
}

/** "2026 여름캠프" held in 2027 is "2027 여름캠프". */
export function nameFor(info: PlanInfo | null, start: string): string {
  const name = info?.name ?? "";
  return info?.startDate && start ? name.replace(info.startDate.slice(0, 4), start.slice(0, 4)) : name;
}

export function planDays(read: PlanRead): number {
  return read.info?.days || Math.max(1, ...read.rows.map((row) => row.day));
}

/** As 준비 일정 추천 does: a day already past is no date to work to. */
export function taskDue({ daysBefore }: PlanTask, start: string, today: string): string | null {
  if (daysBefore === null || !start) return null;
  const due = shiftDay(start, -daysBefore);
  return due < today ? null : due;
}

/** The time a row starts: the plan's, or what the operator put in for a row without one. */
export function rowTime(row: PlanRow, index: number, times: Readonly<Record<number, string>>): string | null {
  return row.startTime ?? (times[index] || null);
}

export function scheduleItem(row: PlanRow, startTime: string): PasteAddItem {
  return {
    day: row.day,
    startTime,
    endTime: row.endTime,
    title: row.title.slice(0, SCHEDULE_TITLE_MAX),
    place: row.place?.slice(0, SCHEDULE_PLACE_MAX) ?? null,
    category: row.category,
    koreaTime: false,
    ...(row.note ? { description: row.note.slice(0, SCHEDULE_DESCRIPTION_MAX) } : {}),
  };
}

/** What the plan's own 또래 question asks for, or null when it is none of the app's. */
function cohortWord(label: string, usual: CohortWord): CohortWord | null {
  if (usual === "AFFILIATION" && /소속/.test(label)) return usual;
  if (/학년/.test(label)) return "GRADE";
  if (/나이|연령/.test(label)) return "AGE";
  if (/또래|출생|생년|기수/.test(label)) return "COHORT";
  return null;
}

/**
 * The event asks what the plan asked: 학년, 나이 or 또래 (#1302). One the app has no word for stays a
 * question of its own.
 */
export function planForm(form: PlanForm, type: EventType): { form: ImportedForm; words: EventWordKeys } {
  const words = eventKind(type).words;
  const asked = form.questions.find((item) => item.use === "COHORT");
  const cohort = asked ? cohortWord(asked.label, words.cohort) : words.cohort;
  return {
    form: { notice: form.notice, questions: cohort ? form.questions : form.questions.map((item) => (item.use === "COHORT" ? { ...item, use: null } : item)) },
    words: cohort ? { ...words, cohort } : words,
  };
}
