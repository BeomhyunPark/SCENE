/**
 * 시간표 블록 (#990): the published schedule as the reference tag's back shows it. Columns are the days, rows are
 * hours from `startHour` to `endHour` (26 = 02:00 the next morning), each item stretches from its start to its end,
 * and items at the same time share their column side by side. Only items for every participant (`ALL`) are printed:
 * 운영진 전용(`STAFF`) and 조장 전용(`LEADERS`) items are left out (DEC-119 Follow-up §4).
 */
import type { PublishedSchedule } from "../api/schedule";

export type TimetableDay = { day: number; label: string };
export type TimetableItem = { day: number; startTime: string; endTime: string | null; endsNextDay: boolean; title: string };
export type TimetableData = { days: TimetableDay[]; items: TimetableItem[] };

/** One item placed in its day column. `top`·`height` are fractions of the hours area; `lane` of `lanes` across. */
export type PlacedBlock = { key: string; title: string; time: string; top: number; height: number; lane: number; lanes: number };
export type TimetableColumn = { day: number; label: string; blocks: PlacedBlock[] };

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "2026-01-29" → "1/29(목)". */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return date;
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}/${d}(${weekday})`;
}

/** Nothing before the schedule is published: the server sends the event's days even then, but there is no table yet. */
export function timetableFrom(schedule: PublishedSchedule | null | undefined): TimetableData {
  if (!schedule || schedule.status !== "PUBLISHED") return { days: [], items: [] };
  return {
    days: schedule.days.map((day) => ({ day: day.day, label: dayLabel(day.date) })),
    items: schedule.items
      .filter((item) => item.audience === "ALL")
      .map(({ day, startTime, endTime, endsNextDay, title }) => ({ day, startTime, endTime, endsNextDay, title })),
  };
}

function minutes(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** An item with no end is drawn one hour long. */
export const DEFAULT_MINUTES = 60;

export function layoutTimetable(data: TimetableData, startHour: number, endHour: number): TimetableColumn[] {
  const from = startHour * 60;
  const to = endHour * 60;
  const span = to - from;
  const columns = new Map<number, { label: string; spans: { key: string; title: string; time: string; start: number; end: number }[] }>();
  for (const day of data.days) columns.set(day.day, { label: day.label, spans: [] });
  data.items.forEach((item, index) => {
    let start = minutes(item.startTime);
    if (start === null) return;
    let end = item.endTime ? minutes(item.endTime) : null;
    if (end === null) end = start + DEFAULT_MINUTES;
    else if (item.endsNextDay || end <= start) end += 24 * 60;
    let day = item.day;
    // Before the first row (a 00:30 item on day 2) belongs to the night of the day before.
    if (start < from && columns.has(day - 1)) {
      day -= 1;
      start += 24 * 60;
      end += 24 * 60;
    }
    const column = columns.get(day);
    if (!column) return;
    const s = Math.max(start, from);
    const e = Math.min(end, to);
    if (e <= s) return;
    column.spans.push({ key: `${index}`, title: item.title, time: item.startTime, start: s, end: e });
  });
  return [...columns.entries()]
    .sort(([a], [b]) => a - b)
    .map(([day, column]) => ({ day, label: column.label, blocks: lanes(column.spans, from, span) }));
}

/** Overlapping items split the column: a cluster of items that touch in time shares as many lanes as it needs. */
function lanes(spans: { key: string; title: string; time: string; start: number; end: number }[], from: number, span: number): PlacedBlock[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: PlacedBlock[] = [];
  let cluster: { block: PlacedBlock; end: number }[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    const count = cluster.reduce((max, c) => Math.max(max, c.block.lane + 1), 1);
    for (const c of cluster) out.push({ ...c.block, lanes: count });
    cluster = [];
  };
  for (const item of sorted) {
    if (item.start >= clusterEnd) {
      flush();
      clusterEnd = -Infinity;
    }
    const used = new Set(cluster.filter((c) => c.end > item.start).map((c) => c.block.lane));
    let lane = 0;
    while (used.has(lane)) lane += 1;
    cluster.push({
      block: { key: item.key, title: item.title, time: item.time, top: (item.start - from) / span, height: (item.end - item.start) / span, lane, lanes: 1 },
      end: item.end,
    });
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  flush();
  return out;
}

/**
 * The hours to draw: the element's range, cut down to the first hour that holds an item and the last one, so empty
 * hours at the start or the end do not leave the table half empty. With no item at all the range stays.
 */
export function visibleHours(data: TimetableData, startHour: number, endHour: number): [number, number] {
  const placed = layoutTimetable(data, startHour, endHour).flatMap((column) => column.blocks);
  if (placed.length === 0) return [startHour, endHour];
  const span = endHour - startHour;
  const first = Math.min(...placed.map((b) => b.top));
  const last = Math.max(...placed.map((b) => b.top + b.height));
  const from = startHour + Math.floor(first * span + 1e-6);
  const to = startHour + Math.ceil(last * span - 1e-6);
  return [from, Math.max(from + 1, to)];
}

/** "07:00" … "01:00": the label of each hour row. */
export function hourLabels(startHour: number, endHour: number): string[] {
  const out: string[] = [];
  for (let h = startHour; h < endHour; h += 1) out.push(`${String(h % 24).padStart(2, "0")}:00`);
  return out;
}
