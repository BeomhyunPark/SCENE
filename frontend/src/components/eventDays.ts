/**
 * 띄엄띄엄 날짜 (#1324). An event runs every day from its start to its end, or on the days it lists
 * (`dates`, 1월 9·10일과 17일). Day n is the nth of those days, as on the server.
 */

const DAY_MS = 86_400_000;
/** As the server: a longer period is not an event period. */
const DAYS_MAX = 366;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function utc(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

function iso(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

/** Every day from `start` to `end`, both included; empty without a start or for a too long period. */
export function rangeDays(start: string | null | undefined, end: string | null | undefined): string[] {
  if (!start) return [];
  const last = end || start;
  const count = Math.round((utc(last) - utc(start)) / DAY_MS) + 1;
  if (!Number.isFinite(count) || count < 1 || count > DAYS_MAX) return [];
  return Array.from({ length: count }, (_, index) => iso(utc(start) + index * DAY_MS));
}

/** The event's days: its listed dates, or every day of its period. */
export function eventDays(event: { startDate?: string | null; endDate?: string | null; dates?: string[] | null }): string[] {
  if (event.dates && event.dates.length > 0) return [...event.dates].sort();
  return rangeDays(event.startDate, event.endDate);
}

/** True when `days` (in order) leave no day out between the first and the last. */
export function consecutive(days: readonly string[]): boolean {
  return days.length < 2 || days.length === rangeDays(days[0], days[days.length - 1]).length;
}

/**
 * The picked days with `day` added, or taken out when it was picked. The last day left stays: an
 * event keeps at least one day.
 */
export function toggleDay(days: readonly string[], day: string): string[] {
  if (days.includes(day)) return days.length > 1 ? days.filter((each) => each !== day) : [...days];
  return [...days, day].sort();
}

/** What a period of `days` sends: both ends, and `dates` only when a day is left out between them. */
export function periodOf(days: readonly string[]): { startDate: string; endDate: string; dates: string[] | null } | null {
  if (days.length === 0) return null;
  const sorted = [...days].sort();
  return {
    startDate: sorted[0],
    endDate: sorted[sorted.length - 1],
    dates: consecutive(sorted) ? null : sorted,
  };
}

function parts(day: string): { year: number; month: number; date: number; weekday: string } {
  const at = new Date(utc(day));
  return { year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, date: at.getUTCDate(), weekday: WEEKDAYS[at.getUTCDay()] };
}

/** Runs of days in a row: [9, 10], [17]. */
function runs(days: readonly string[]): string[][] {
  const out: string[][] = [];
  for (const day of [...days].sort()) {
    const run = out[out.length - 1];
    if (run && utc(day) - utc(run[run.length - 1]) === DAY_MS) run.push(day);
    else out.push([day]);
  }
  return out;
}

/**
 * Days apart for a list row, as eventDateRange writes a period: `2027. 1. 9–10, 17`,
 * `2027. 1. 30–31, 2. 6`.
 */
export function apartDateRange(days: readonly string[]): string {
  let year = 0;
  let month = 0;
  const pieces = runs(days).map((run) => {
    const first = parts(run[0]);
    const last = parts(run[run.length - 1]);
    const head =
      first.year !== year
        ? `${first.year}. ${first.month}. ${first.date}`
        : first.month !== month
          ? `${first.month}. ${first.date}`
          : `${first.date}`;
    year = last.year;
    month = last.month;
    if (run.length === 1) return head;
    const tail = last.month !== first.month || last.year !== first.year ? `${last.month}. ${last.date}` : `${last.date}`;
    return `${head}–${tail}`;
  });
  return pieces.join(", ");
}

/** Days apart in words, as eventPeriod writes a period: `1월 9일 (토) – 10일 (일), 17일 (일)`. */
export function apartPeriod(days: readonly string[]): string {
  let month = 0;
  const word = (day: string) => {
    const at = parts(day);
    const text = at.month === month ? `${at.date}일 (${at.weekday})` : `${at.month}월 ${at.date}일 (${at.weekday})`;
    month = at.month;
    return text;
  };
  return runs(days)
    .map((run) => (run.length === 1 ? word(run[0]) : `${word(run[0])} – ${word(run[run.length - 1])}`))
    .join(", ");
}

/** Days apart in a heading: `2027년 1월 9일 – 10일, 17일`, the year once and a month where it changes. */
export function apartKoreanDates(days: readonly string[]): string {
  let year = 0;
  let month = 0;
  const word = (day: string) => {
    const at = parts(day);
    const text =
      at.year !== year ? `${at.year}년 ${at.month}월 ${at.date}일` : at.month !== month ? `${at.month}월 ${at.date}일` : `${at.date}일`;
    year = at.year;
    month = at.month;
    return text;
  };
  return runs(days)
    .map((run) => (run.length === 1 ? word(run[0]) : `${word(run[0])} – ${word(run[run.length - 1])}`))
    .join(", ");
}

/** One picked day on its chip: `9일 (토)`, with the month where it changes: `1월 9일 (토)`. */
export function dayChipLabels(days: readonly string[]): string[] {
  let month = 0;
  return [...days].sort().map((day) => {
    const at = parts(day);
    const text = at.month === month ? `${at.date}일 (${at.weekday})` : `${at.month}월 ${at.date}일 (${at.weekday})`;
    month = at.month;
    return text;
  });
}
