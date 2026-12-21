import { apartPeriod } from "../eventDays";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function parts(date: string): { year: number; month: number; day: number; weekday: string } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const at = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return { year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, day: at.getUTCDate(), weekday: WEEKDAYS[at.getUTCDay()] };
}

/** `2월 25일 (목) – 27일 (토)`, `2월 28일 (일) – 3월 2일 (화)`, or one day. Null without a start. */
export function eventPeriod(startDate: string | null, endDate: string | null, dates?: string[] | null): string | null {
  // 띄엄띄엄 날짜 (#1324): `1월 9일 (토) – 10일 (일), 17일 (일)`.
  if (dates?.length) return apartPeriod(dates);
  const start = startDate ? parts(startDate) : null;
  if (!start) return null;
  const first = `${start.month}월 ${start.day}일 (${start.weekday})`;
  const end = endDate ? parts(endDate) : null;
  if (!end || endDate === startDate) return first;
  const last = end.month === start.month && end.year === start.year ? `${end.day}일 (${end.weekday})` : `${end.month}월 ${end.day}일 (${end.weekday})`;
  return `${first} – ${last}`;
}
