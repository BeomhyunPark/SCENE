import type { DayShape } from "../../api/eventKinds";
import type { SetupColumn, SetupDay } from "../../api/forms";

/**
 * A day the operator has not set yet, in the kind's shape (#1297). `STAY` is a usual retreat: arrive
 * for dinner and worship, full days in between, leave after lunch. `DAYTIME` has lunch each day and
 * `FULL` three meals each day.
 */
export function suggestedDay(index: number, days: number, shape: DayShape = "STAY"): SetupDay {
  if (shape === "DAYTIME") return { breakfast: false, lunch: true, dinner: false, worship: false };
  if (shape === "FULL") return { breakfast: true, lunch: true, dinner: true, worship: false };
  if (days === 1) return { breakfast: false, lunch: true, dinner: true, worship: true };
  if (index === 0) return { breakfast: false, lunch: false, dinner: true, worship: true };
  if (index === days - 1) return { breakfast: true, lunch: true, dinner: false, worship: false };
  return { breakfast: true, lunch: true, dinner: true, worship: true };
}

/**
 * A saved day table fitted to a new day count (DEC-092, same as `FormSetup.fitSchedule` on the
 * server for `STAY`). The first day stays first and the last day last; middle days keep their place and a new
 * middle day copies the last saved middle day, or is a full day. A one-day table starts over.
 */
export function fitSchedule(
  saved: SetupDay[] | undefined,
  days: number,
  shape: DayShape = "STAY",
  columns?: readonly SetupColumn[],
): SetupDay[] {
  const before = saved?.length ?? 0;
  return Array.from({ length: days }, (_, index) => {
    const source = saved === undefined ? undefined : fittedSource(saved, before, index, days);
    if (source) return { ...source };
    const day = suggestedDay(index, days, shape);
    // A new day of a table with the operator's columns (#1320): only the columns it has.
    return columns ? Object.fromEntries(columns.map((column) => [column.key, day[column.key] === true])) : day;
  });
}

function fittedSource(saved: SetupDay[], before: number, index: number, days: number): SetupDay | undefined {
  if (before === days) return saved[index];
  if (before < 2 || days < 2) return undefined;
  if (index === 0) return saved[0];
  if (index === days - 1) return saved[before - 1];
  if (before === 2) return undefined;
  return saved[Math.min(index, before - 2)];
}
