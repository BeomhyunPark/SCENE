/**
 * 큐시트 시각 (DEC-177). Only the item's start and each cue's length are stored; every clock on the sheet is
 * worked out here, so a longer 찬양 moves everything after it. While the item is running, a cue that was
 * started keeps its real time and the ones after it follow from there.
 */
export type CueTiming = { minutes: number; /** Epoch ms when 다음 순서 started it, or null. */ startedAt: number | null };

export type CueClock = { start: number; state: "past" | "now" | "ahead" };
export type CueTimes = { rows: CueClock[]; end: number; current: number };

const MINUTE = 60_000;

/** `start`: the item's start; `now`: the clock while running. Times are epoch ms. */
export function cueTimes(cues: readonly CueTiming[], start: number, now: number): CueTimes {
  let current = -1;
  cues.forEach((cue, index) => {
    if (cue.startedAt !== null) current = index;
  });
  let at = start;
  const rows = cues.map((cue, index): CueClock => {
    const from = cue.startedAt ?? at;
    at = from + cue.minutes * MINUTE;
    // The running cue has gone over its length: what comes next cannot start before now.
    if (index === current) at = Math.max(at, Math.floor(now / MINUTE) * MINUTE);
    return { start: from, state: index < current ? "past" : index === current ? "now" : "ahead" };
  });
  return { rows, end: at, current };
}
