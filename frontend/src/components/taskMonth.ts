import type { TaskDates, TaskStatus, TaskTimes } from "../api/tasks";

/**
 * 준비 업무 월 달력 (#475). Pure date helpers on "YYYY-MM-DD" strings (UTC arithmetic, so the browser's
 * own zone never shifts a day). "Today" comes from the event zone (DEC-131, Seoul by default) through `localDate`.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export { WEEKDAYS };

export type Month = { year: number; month: number };

function utc(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function iso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function monthOf(date: string): Month {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

export function addMonths(at: Month, delta: number): Month {
  const index = at.year * 12 + (at.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function monthLabel(at: Month): string {
  return `${at.year}년 ${at.month}월`;
}

/** Six weeks from the Sunday on or before the 1st: 42 dates, so every month has the same height. */
export function monthGrid(at: Month): string[] {
  const first = Date.UTC(at.year, at.month - 1, 1);
  const start = first - new Date(first).getUTCDay() * DAY_MS;
  return Array.from({ length: 42 }, (_, index) => iso(start + index * DAY_MS));
}

export function inMonth(date: string, at: Month): boolean {
  const { year, month } = monthOf(date);
  return year === at.year && month === at.month;
}

/** "1월 15일 (금)" */
export function dayLabel(date: string): string {
  const day = new Date(utc(date));
  return `${day.getUTCMonth() + 1}월 ${day.getUTCDate()}일 (${WEEKDAYS[day.getUTCDay()]})`;
}

/** "1/10–1/15", "~1/15", or "" without dates. */
export function periodText(task: TaskDates): string {
  const short = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
  if (!task.dueDate) return "";
  if (!task.startDate || task.startDate === task.dueDate) return `~${short(task.dueDate)}`;
  return `${short(task.startDate)}–${short(task.dueDate)}`;
}

/** A task covers its start (or due) day through its due day. */
export function covers(task: TaskDates, date: string): boolean {
  if (!task.dueDate) return false;
  return (task.startDate ?? task.dueDate) <= date && date <= task.dueDate;
}

/** Where a day sits in a task's bar, so a multi-day task reads as one bar across the week. */
export function barPart(task: TaskDates, date: string): "single" | "start" | "middle" | "end" {
  const start = task.startDate ?? task.dueDate;
  if (start === task.dueDate) return "single";
  if (date === start) return "start";
  if (date === task.dueDate) return "end";
  return "middle";
}

export function inPeriod(date: string, period: { startDate: string | null; endDate: string | null }): boolean {
  if (!period.startDate) return false;
  return period.startDate <= date && date <= (period.endDate ?? period.startDate);
}

/** Past due and still open: the due day is before today and the task is not done or cancelled. */
export function overdue(task: TaskDates & { status: TaskStatus }, today: string): boolean {
  return task.dueDate !== null && task.dueDate < today && (task.status === "TODO" || task.status === "DOING");
}

/** 내 할 일 묶음 (#1139): 마감 지남 → 이번 주(일–토) → 그 뒤 → 마감 없음. */
export type MyTaskGroupKey = "overdue" | "week" | "later" | "undated";

/** The Saturday that ends the Sunday-first week holding `today` (the same week the month grid draws). */
export function weekEnd(today: string): string {
  return iso(utc(today) + (6 - new Date(utc(today)).getUTCDay()) * DAY_MS);
}

/**
 * The open tasks `userId` is assigned to (주·부담당 모두), grouped by due date and ordered by day and time
 * inside each group. Empty groups are left out; done and cancelled tasks never appear.
 */
export function myTaskGroups<T extends TaskDates & Partial<TaskTimes> & { status: TaskStatus; assignees: readonly { userId: string }[] }>(
  tasks: readonly T[],
  userId: string,
  today: string,
): { key: MyTaskGroupKey; tasks: T[] }[] {
  const end = weekEnd(today);
  const mine = tasks.filter(
    (task) => (task.status === "TODO" || task.status === "DOING") && task.assignees.some((assignee) => assignee.userId === userId),
  );
  const keyOf = (task: T): MyTaskGroupKey =>
    task.dueDate === null ? "undated" : task.dueDate < today ? "overdue" : task.dueDate <= end ? "week" : "later";
  const keys: MyTaskGroupKey[] = ["overdue", "week", "later", "undated"];
  return keys
    .map((key) => ({ key, tasks: byDueThenTime(mine.filter((task) => keyOf(task) === key)) }))
    .filter((group) => group.tasks.length > 0);
}

/** Soonest due day first (the day that makes a task late), then the usual date and time order. */
function byDueThenTime<T extends TaskDates & Partial<TaskTimes>>(tasks: readonly T[]): T[] {
  return byDateTime(tasks).sort((a, b) => compare(a.dueDate ?? "\uffff", b.dueDate ?? "\uffff"));
}

/** The range picked by pressing on one day and letting go on another, earlier first. */
export function pickedRange(from: string, to: string): { startDate: string; dueDate: string } {
  return from <= to ? { startDate: from, dueDate: to } : { startDate: to, dueDate: from };
}

/**
 * Rows for one week so a multi-day task keeps the same row on every day it covers (one straight bar).
 * Earlier starts and longer tasks take the upper rows.
 */
export function weekLanes<T extends TaskDates & Partial<TaskTimes> & { taskId: string }>(week: readonly string[], tasks: readonly T[]): Map<string, number> {
  const first = week[0];
  const last = week[week.length - 1];
  const inWeek = tasks
    .filter((task) => task.dueDate !== null && (task.startDate ?? task.dueDate) <= last && task.dueDate >= first)
    .map((task) => ({ task, from: Math.max(week.indexOf(clamp(task.startDate ?? task.dueDate!, first, last)), 0), to: week.indexOf(clamp(task.dueDate!, first, last)) }))
    .sort(
      (a, b) =>
        a.from - b.from ||
        b.to - b.from - (a.to - a.from) ||
        compare(timeOn(a.task, week[a.from]) ?? "", timeOn(b.task, week[b.from]) ?? ""),
    );
  const lanes = new Map<string, number>();
  const busyUntil: number[] = [];
  for (const entry of inWeek) {
    let lane = busyUntil.findIndex((until) => until < entry.from);
    if (lane === -1) lane = busyUntil.length;
    busyUntil[lane] = entry.to;
    lanes.set(entry.task.taskId, lane);
  }
  return lanes;
}

function clamp(date: string, first: string, last: string): string {
  return date < first ? first : date > last ? last : date;
}

/** "00:00" … "23:50": the times a task may take (#833, 10-minute step like the server). */
export const TASK_TIMES: readonly string[] = Array.from({ length: 24 * 6 }, (_, index) => {
  const hour = String(Math.floor(index / 6)).padStart(2, "0");
  return `${hour}:${String((index % 6) * 10).padStart(2, "0")}`;
});

/**
 * The time shown before a task's title on one day (#833), or null for all day. A one-day task shows its
 * start time, else its due time. A longer task shows its start time on the start day and its due time on
 * the due day.
 */
export function timeOn(task: TaskDates & Partial<TaskTimes>, date: string): string | null {
  if (!task.dueDate) return null;
  const start = task.startDate ?? task.dueDate;
  if (start === task.dueDate) return task.startTime ?? task.dueTime ?? null;
  if (date === start) return task.startTime ?? null;
  if (date === task.dueDate) return task.dueTime ?? null;
  return null;
}

/** The time on the day a task starts: what the list shows and sorts by. */
export function leadTime(task: TaskDates & Partial<TaskTimes>): string | null {
  return task.dueDate ? timeOn(task, task.startDate ?? task.dueDate) : null;
}

/** All-day first, then by time, so a day reads like a calendar day. Stable for equal times. */
export function byTimeOn<T extends TaskDates & Partial<TaskTimes>>(tasks: readonly T[], date: string): T[] {
  return [...tasks].sort((a, b) => compare(timeOn(a, date) ?? "", timeOn(b, date) ?? ""));
}

/**
 * The list order (#833): by the day a task starts, then all-day before timed and by time within that day.
 * Tasks without dates keep their order at the end.
 */
export function byDateTime<T extends TaskDates & Partial<TaskTimes>>(tasks: readonly T[]): T[] {
  const key = (task: T) => (task.dueDate ? `${task.startDate ?? task.dueDate} ${leadTime(task) ?? ""}` : "\uffff");
  return [...tasks].sort((a, b) => compare(key(a), key(b)));
}

/** Plain code-unit order: "YYYY-MM-DD HH:mm" keys sort as text. */
function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The first field the server would reject for this date/time set (#475, #833), or null. Same order and
 * fields as the server: the date range on `dueDate`, a time without its date on that time, and a start
 * time after the due time on one day on `dueTime`.
 */
export function scheduleProblem(value: TaskDates & TaskTimes): "dueDate" | "startTime" | "dueTime" | null {
  const { startDate, dueDate, startTime, dueTime } = value;
  if (startDate && (!dueDate || startDate > dueDate)) return "dueDate";
  if (startTime && !startDate) return "startTime";
  if (dueTime && !dueDate) return "dueTime";
  if (startTime && dueTime && startDate === dueDate && startTime > dueTime) return "dueTime";
  return null;
}

/** The period with its times (#833): "1/10 09:00–1/15 18:00", "1/15 09:00–14:00", "~1/15 14:00", or periodText. */
export function scheduleText(task: TaskDates & Partial<TaskTimes>): string {
  if (!task.dueDate) return "";
  const startTime = task.startTime ?? null;
  const dueTime = task.dueTime ?? null;
  if (!startTime && !dueTime) return periodText(task);
  const short = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
  const start = task.startDate ?? task.dueDate;
  if (start === task.dueDate) {
    if (startTime && dueTime) return `${short(start)} ${startTime}–${dueTime}`;
    if (startTime) return `${short(start)} ${startTime}`;
    return `~${short(task.dueDate)} ${dueTime}`;
  }
  return `${short(start)}${startTime ? ` ${startTime}` : ""}–${short(task.dueDate)}${dueTime ? ` ${dueTime}` : ""}`;
}

/** "2027년 1월 12일". */
export function longDate(date: string): string {
  return `${Number(date.slice(0, 4))}년 ${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
}

/** "1월 12일" for the schedule chips: same on every width, like the rest of the task screens. */
export function monthDay(date: string): string {
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
}

/** "오전 10:00", "오후 2:30", "오전 12:00" (midnight), "오후 12:00" (noon) from "HH:mm". */
export function clockText(time: string): string {
  const hour = Number(time.slice(0, 2));
  const half = hour < 12 ? "오전" : "오후";
  return `${half} ${hour % 12 === 0 ? 12 : hour % 12}:${time.slice(3, 5)}`;
}

/** 날짜와 시각을 글자로 든 입력 값 (비어 있으면 ""). */
export type ScheduleTimes = { startDate: string; dueDate: string; startTime: string; dueTime: string };

/** 종일을 끌 때 시각 칸이 처음 갖는 값. 시각이 비어 있는 채로는 보이지 않으므로 날짜가 있는 쪽에만 채운다. */
export const DEFAULT_START_TIME = "09:00";
export const DEFAULT_DUE_TIME = "10:00";

/** 종일을 끈 때의 시각: 날짜가 있는 쪽에 비어 있는 시각을 채운다. 종일이면 시각을 모두 비운다. */
export function withAllDay(value: ScheduleTimes, allDay: boolean): ScheduleTimes {
  if (allDay) return { ...value, startTime: "", dueTime: "" };
  return {
    ...value,
    startTime: value.startDate ? value.startTime || DEFAULT_START_TIME : "",
    dueTime: value.dueDate ? value.dueTime || DEFAULT_DUE_TIME : "",
  };
}
