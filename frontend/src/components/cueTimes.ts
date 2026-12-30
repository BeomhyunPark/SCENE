/**
 * 큐시트 시각 (DEC-177). Only the item's start and each cue's length are stored; every clock on the sheet is
 * worked out here, so a longer 찬양 moves everything after it. While the item runs, a cue that was started
 * keeps its real time and the ones after it follow from there.
 */
export type CueTiming = { minutes: number; /** Epoch ms when it really started, or null. */ startedAt: number | null };

export type CueClock = { start: number; state: "past" | "now" | "ahead" };
export type CueTimes = {
  rows: CueClock[];
  /** When the last cue ends. */
  end: number;
  /** The running cue, or -1. */
  current: number;
  /** Ms left of the running cue; negative once it has gone over. 0 with none running. */
  left: number;
  /** Whole minutes behind the plan, 0 when on time or early. */
  late: number;
};

const MINUTE = 60_000;

/** `start`: the item's start; `now`: the clock while running. Both epoch ms. */
export function cueTimes(cues: readonly CueTiming[], start: number, now: number): CueTimes {
  // The one started last: a finished cue dragged below it does not run again.
  let current = -1;
  cues.forEach((cue, index) => {
    if (cue.startedAt !== null && (current < 0 || cue.startedAt > (cues[current].startedAt ?? 0))) current = index;
  });
  let at = start;
  let left = 0;
  const rows = cues.map((cue, index): CueClock => {
    const from = index <= current && cue.startedAt !== null ? cue.startedAt : at;
    at = from + cue.minutes * MINUTE;
    if (index !== current) return { start: from, state: index < current ? "past" : "ahead" };
    left = at - now;
    // The last cue has run its length: the sheet is over.
    if (left <= 0 && index === cues.length - 1) return { start: from, state: "past" };
    // It has gone over: what comes next cannot start before now.
    at = Math.max(at, now);
    return { start: from, state: "now" };
  });
  const planned = start + cues.reduce((sum, cue) => sum + cue.minutes, 0) * MINUTE;
  return { rows, end: at, current, left, late: current < 0 ? 0 : Math.max(0, Math.floor((at - planned) / MINUTE)) };
}

/** "24분 남음", and "3분 지남" as soon as the length is used up. */
export function leftText(left: number): string {
  return left > 0 ? `${Math.ceil(left / MINUTE)}분 남음` : `${Math.max(1, Math.ceil(-left / MINUTE))}분 지남`;
}

/** The list with `cueId` moved to `index`. */
export function reordered<T extends { cueId: string }>(cues: readonly T[], cueId: string, index: number): T[] {
  const moving = cues.find((cue) => cue.cueId === cueId);
  if (!moving) return [...cues];
  const rest = cues.filter((cue) => cue.cueId !== cueId);
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, moving);
  return rest;
}
