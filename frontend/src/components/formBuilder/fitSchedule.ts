import type { SetupDay } from "../../api/forms";

/** A usual retreat: arrive for dinner and worship, full days in between, leave after lunch. */
export function suggestedDay(index: number, days: number): SetupDay {
  if (days === 1) return { breakfast: false, lunch: true, dinner: true, worship: true };
  if (index === 0) return { breakfast: false, lunch: false, dinner: true, worship: true };
  if (index === days - 1) return { breakfast: true, lunch: true, dinner: false, worship: false };
  return { breakfast: true, lunch: true, dinner: true, worship: true };
}

/**
 * A saved day table fitted to a new day count (DEC-092, same as `FormSetup.fitSchedule` on the
 * server). The first day stays first and the last day last; middle days keep their place and a new
 * middle day copies the last saved middle day, or is a full day. A one-day table starts over.
 */
export function fitSchedule(saved: SetupDay[] | undefined, days: number): SetupDay[] {
  const before = saved?.length ?? 0;
  return Array.from({ length: days }, (_, index) => {
    const source = saved === undefined ? undefined : fittedSource(saved, before, index, days);
    return source ? { ...source } : suggestedDay(index, days);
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
