import { SCHEDULE_PLACE_MAX, SCHEDULE_TITLE_MAX, type ScheduleCategory, type ScheduleDay, type ScheduleItem } from "../api/schedule";
import type { PasteAddItem, PasteDraftRow } from "../api/schedulePaste";

/**
 * One row of the 붙여넣기 table (DEC-104). It starts from what the server checked and is checked again
 * here with the same rules after every edit, so a fixed row can be added and a broken one cannot.
 * `endUnknown`: the server could not read the end time; it stays a problem until the end field is touched
 * (an empty end is otherwise fine).
 */
export type PasteRow = {
  key: string;
  include: boolean;
  day: number | null;
  startTime: string;
  endTime: string;
  title: string;
  place: string;
  category: ScheduleCategory;
  endUnknown: boolean;
  /** The server read a day outside the period (kept to say so until a day is picked). */
  dayOutside: boolean;
  original: PasteDraftRow["original"];
  /** #1411: the times are Korea's. */
  koreaTime: boolean;
};

export function rowOf(draft: PasteDraftRow, key: string): Omit<PasteRow, "include"> {
  return {
    key,
    day: draft.day,
    startTime: draft.startTime ?? "",
    endTime: draft.endTime ?? "",
    title: draft.title,
    place: draft.place ?? "",
    category: draft.category,
    endUnknown: draft.problems.includes("END_UNKNOWN"),
    dayOutside: draft.problems.includes("DAY_OUT_OF_PERIOD"),
    original: draft.original,
    koreaTime: draft.koreaTime,
  };
}

/** Short Korean lines for what keeps the row out; empty when it can be added. */
export function rowProblems(row: Omit<PasteRow, "include">, days: ScheduleDay[]): string[] {
  const out: string[] = [];
  const said = (value: string) => (value ? ` (원문 ${value})` : "");
  if (row.day === null || !days.some((entry) => entry.day === row.day)) {
    out.push(row.dayOutside ? `행사 기간 밖이에요${said(row.original.day)}` : row.original.day ? `일차를 알 수 없어요${said(row.original.day)}` : "일차를 골라 주세요");
  }
  if (!/^\d{2}:\d{2}$/.test(row.startTime)) out.push(`시작 시각을 넣어 주세요${said(row.original.startTime)}`);
  if (row.endUnknown) out.push(`끝 시각을 확인해 주세요${said(row.original.endTime)}`);
  else if (row.endTime && /^\d{2}:\d{2}$/.test(row.startTime) && row.endTime <= row.startTime) out.push("끝 시각이 시작보다 늦어야 해요");
  const title = row.title.trim();
  if (!title) out.push("제목을 넣어 주세요");
  else if ([...title].length > SCHEDULE_TITLE_MAX) out.push(`제목은 ${SCHEDULE_TITLE_MAX}자까지예요`);
  if ([...row.place.trim()].length > SCHEDULE_PLACE_MAX) out.push(`장소는 ${SCHEDULE_PLACE_MAX}자까지예요`);
  return out;
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/**
 * The working-copy item this row likely repeats (DEC-104 §5): the same day and either the same start and
 * title, or both 식사 (or both 집회) starting within an hour — the 식사·집회 items the form setup put in
 * by itself (DEC-090) are the usual case.
 */
export function existingMatch(row: Omit<PasteRow, "include">, items: ScheduleItem[]): ScheduleItem | null {
  if (row.day === null || !/^\d{2}:\d{2}$/.test(row.startTime)) return null;
  const title = row.title.trim();
  for (const item of items) {
    if (item.outOfPeriod || item.day !== row.day) continue;
    if (item.startTime === row.startTime && item.title.trim() === title) return item;
    if ((row.category === "MEAL" || row.category === "WORSHIP") && item.category === row.category && Math.abs(minutes(item.startTime) - minutes(row.startTime)) <= 60) {
      return item;
    }
  }
  return null;
}

export function addItemOf(row: PasteRow): PasteAddItem {
  return {
    day: row.day ?? 1,
    startTime: row.startTime,
    endTime: row.endTime || null,
    title: row.title.trim(),
    place: row.place.trim() || null,
    category: row.category,
    koreaTime: row.koreaTime,
  };
}
