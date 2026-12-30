import type { FollowingTimes, ScheduleBoard, ScheduleItem, ScheduleItemInput } from "../api/schedule";
import { koreaGap } from "./koreaClock";
import { clockOf, DAY_MINUTES, minutesOf } from "./timetable";

/**
 * 뒤 일정 함께 미루기 (DEC-171). When an item ends later (or earlier) than before, the items after it that
 * day can all move by the same minutes, or breaks and empty time can take up the delay so that only the
 * items before it is used up move. Pure functions: the editor shows the plan and sends the moves.
 */
export type FollowingMode = "none" | "all" | "absorb";

export type FollowingMove = {
  item: ScheduleItem;
  startTime: string;
  endTime: string | null;
  /** The new start would be the next day: the item stays where it is. */
  pastMidnight: boolean;
  /** A break that got shorter, in minutes. */
  shortened: { from: number; to: number } | null;
};

export type FollowingPlan = {
  /** Minutes the end (or the start, without an end) moved. */
  delta: number;
  all: FollowingMove[];
  /** null when it would do the same as another choice, which `absorbAs` names. */
  absorb: FollowingMove[] | null;
  absorbAs: FollowingMode;
};

/** A break never gets shorter than this. */
const BREAK_MIN = 10;

function isBreak(item: ScheduleItem): boolean {
  return item.category === "FREE" || /휴식|쉬는\s?시간|자유\s?시간/.test(item.title);
}

type Span = { startTime: string; endTime: string | null };

function endMinute(span: Span): number | null {
  if (!span.endTime) return null;
  const end = minutesOf(span.endTime);
  return end < minutesOf(span.startTime) ? end + DAY_MINUTES : end;
}

export function followingPlan(board: Pick<ScheduleBoard, "items" | "timeZone" | "days">, itemId: string, before: ScheduleItemInput, after: ScheduleItemInput): FollowingPlan | null {
  if (before.day !== after.day || before.koreaTime !== after.koreaTime || !/^\d{2}:\d{2}$/.test(after.startTime)) return null;
  const oldEnd = endMinute(before);
  const newEnd = endMinute(after);
  const delta = oldEnd !== null && newEnd !== null ? newEnd - oldEnd : minutesOf(after.startTime) - minutesOf(before.startTime);
  if (delta === 0) return null;

  // Every item on one clock: a Korea-time item of an event abroad sits at its local hour (#1411).
  const date = board.days.find((entry) => entry.day === before.day)?.date ?? null;
  const gap = koreaGap(board.timeZone, date);
  const at = (minute: number, koreaTime: boolean) => minute - (koreaTime ? gap : 0);
  const anchor = at(oldEnd ?? minutesOf(before.startTime), before.koreaTime);
  const others = board.items
    .filter((item) => item.day === before.day && item.itemId !== itemId && !item.outOfPeriod)
    .map((item) => {
      const end = endMinute(item);
      return { item, start: at(minutesOf(item.startTime), item.koreaTime), end: end === null ? null : at(end, item.koreaTime) };
    });
  const later = others.filter((row) => (oldEnd === null ? row.start > anchor : row.start >= anchor)).sort((a, b) => a.start - b.start);
  if (later.length === 0) return null;

  const move = (row: (typeof later)[number], startBy: number, endBy: number): FollowingMove => {
    const start = minutesOf(row.item.startTime) + startBy;
    const end = endMinute(row.item);
    const length = end === null ? null : end - minutesOf(row.item.startTime);
    return {
      item: row.item,
      pastMidnight: start < 0 || start >= DAY_MINUTES,
      startTime: clockOf(start),
      endTime: end === null ? null : clockOf(end + endBy),
      shortened: length !== null && startBy !== endBy ? { from: length, to: length + endBy - startBy } : null,
    };
  };
  const all = later.map((row) => move(row, delta, delta));

  let absorb: FollowingMove[] | null = null;
  let absorbAs: FollowingMode = "all";
  if (delta > 0) {
    // An item without an end lasts, as far as we know, until the next one starts.
    const nextStart = (start: number) => Math.min(...others.filter((row) => row.start > start).map((row) => row.start), 2 * DAY_MINUTES);
    const busy = others.filter((row) => !isBreak(row.item) || row.end === null).map((row) => ({ start: row.start, end: row.end ?? nextStart(row.start) }));
    if (oldEnd === null) busy.push({ start: anchor, end: nextStart(anchor) });
    const breaks = later.flatMap((row) => (isBreak(row.item) && row.end !== null ? [{ start: row.start, end: row.end, spare: Math.max(0, row.end - row.start - BREAK_MIN) }] : []));
    // Walk the day from the old end: each free minute takes one minute off the delay left.
    const delays = new Map<number, number>();
    let left = delta;
    for (let minute = anchor; minute <= 2 * DAY_MINUTES; minute += 1) {
      delays.set(minute, left);
      if (left === 0 || busy.some((span) => span.start <= minute && minute < span.end)) continue;
      const here = breaks.filter((span) => span.start <= minute && minute < span.end);
      if (here.some((span) => span.spare === 0)) continue;
      for (const span of here) span.spare -= 1;
      left -= 1;
    }
    const moved = later
      .map((row) => {
        const startBy = delays.get(row.start) ?? 0;
        return move(row, startBy, row.end === null ? startBy : (delays.get(row.end) ?? 0));
      })
      .filter((entry) => entry.startTime !== entry.item.startTime || entry.endTime !== entry.item.endTime);
    const same = moved.length === all.length && moved.every((entry, index) => entry.startTime === all[index].startTime && entry.endTime === all[index].endTime);
    absorbAs = moved.length === 0 ? "none" : same ? "all" : "absorb";
    if (absorbAs === "absorb") absorb = moved;
  }
  return { delta, all, absorb, absorbAs };
}

/** 휴식 줄이기 stays picked when the time changes; where it equals another choice, that one is shown. */
export function shownMode(plan: FollowingPlan, mode: FollowingMode): FollowingMode {
  return mode === "absorb" ? plan.absorbAs : mode;
}

/** What the save sends: the rows on screen that are still ticked. */
export function movesOf(plan: FollowingPlan | null, mode: FollowingMode, kept: ReadonlySet<string>): FollowingTimes[] {
  if (!plan) return [];
  const shown = shownMode(plan, mode);
  const rows = shown === "none" ? [] : shown === "all" ? plan.all : (plan.absorb ?? []);
  return rows
    .filter((move) => !move.pastMidnight && !kept.has(move.item.itemId))
    .map((move) => ({ itemId: move.item.itemId, expectedVersion: move.item.version, startTime: move.startTime, endTime: move.endTime }));
}

/** "30분", "1시간", "1시간 20분". */
export function durationText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours}시간` : "", rest || !hours ? `${rest}분` : ""].filter(Boolean).join(" ");
}
