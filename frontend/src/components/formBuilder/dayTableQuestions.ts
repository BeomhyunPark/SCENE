import { josa } from "../../api/eventWords";
import { columnWord, type FormSetup, type SetupColumn } from "../../api/forms";
import type { PresetWording } from "./presetWording";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/**
 * One question the day table puts on the form: its title and the choices a participant sees, by
 * day. A choice reads `day` and then the item, `1월 9일 (토) 점심부터`; a day of null stands alone.
 */
export type TableQuestion = { title: string; days: { day: string | null; items: string[] }[] };

/** Example: `1월 9일 (토)`, the server's `FormPreset.dayLabel`. */
function dayLabel(date: string): string {
  const at = new Date(`${date}T00:00:00Z`);
  return `${at.getUTCMonth() + 1}월 ${at.getUTCDate()}일 (${WEEKDAYS[at.getUTCDay()]})`;
}

/**
 * The questions a participant sees because of the day table, as the server's `FormPreset` builds
 * them from the same setup: the card shows them under the table while the operator checks cells.
 * Null when no one is asked, so the table only counts meals. `days` are the event's dates.
 */
export function dayTableQuestions(
  setup: FormSetup,
  days: readonly string[],
  columns: readonly SetupColumn[],
  meeting: string,
  wording: PresetWording,
): TableQuestion[] | null {
  const { partial, worshipOnly, mode } = setup.attendance;
  if (!partial && !worshipOnly) return null;
  const slots = setup.schedule.flatMap((day, index) =>
    days[index] === undefined
      ? []
      : columns
          .filter((column) => day[column.key] === true)
          .map((column) => ({ day: index, word: columnWord(column, meeting), worship: column.kind === "WORSHIP" })),
  );
  // The slots of each day in order, each word with `suffix`.
  const byDay = (list: typeof slots, suffix = "") =>
    [...new Set(list.map((slot) => slot.day))].map((day) => ({
      day: dayLabel(days[day]),
      items: list.filter((slot) => slot.day === day).map((slot) => `${slot.word}${suffix}`),
    }));
  const out: TableQuestion[] = [];
  if (partial && mode === "RANGE") {
    out.push(
      { title: wording.arrivalSlot, days: byDay(slots, "부터") },
      { title: wording.departureSlot, days: byDay(slots, "까지") },
    );
  } else if (partial && mode === "DAYS") {
    const chosen = [...new Set(slots.map((slot) => slot.day))];
    out.push({
      title: "참석하는 날짜를 모두 골라 주세요",
      days: chosen.length > 0 ? [{ day: null, items: chosen.map((day) => dayLabel(days[day])) }] : [],
    });
  } else if (mode === "SLOTS" || mode === "DAY_SLOTS") {
    out.push({ title: "참석할 프로그램과 식사를 선택해 주세요", days: byDay(slots) });
  }
  if (worshipOnly && mode === "RANGE") {
    out.push({
      title: `참석할 ${josa(meeting, "를")} 선택해 주세요`,
      days: byDay(slots.filter((slot) => slot.worship)),
    });
  }
  return out;
}
