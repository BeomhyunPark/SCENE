import { describe, expect, it } from "vitest";
import { cueTimes, leftText, reordered } from "./cueTimes";

const START = Date.parse("2027-02-25T19:30:00+09:00");
const at = (minutes: number) => START + minutes * 60_000;
const cue = (minutes: number, startedAt: number | null = null) => ({ minutes, startedAt });
const offsets = (times: ReturnType<typeof cueTimes>) => times.rows.map((row) => (row.start - START) / 60_000);

describe("cueTimes (DEC-177)", () => {
  it("starts each cue where the one before ends", () => {
    const times = cueTimes([cue(25), cue(5), cue(40)], START, START);
    expect(offsets(times)).toEqual([0, 25, 30]);
    expect(times.end).toBe(at(70));
    expect(times.current).toBe(-1);
    expect(times.late).toBe(0);
    expect(offsets(cueTimes([cue(35), cue(5), cue(40)], START, START))).toEqual([0, 35, 40]);
  });

  it("follows the real start of the cue that runs", () => {
    const times = cueTimes([cue(25, at(2)), cue(5, at(34)), cue(40)], START, at(36));
    expect(offsets(times)).toEqual([2, 34, 39]);
    expect(times.rows.map((row) => row.state)).toEqual(["past", "now", "ahead"]);
    expect(times.left).toBe(3 * 60_000);
    expect(times.late).toBe(9);
  });

  it("pushes what comes next while the running cue goes over", () => {
    const times = cueTimes([cue(25, at(0)), cue(5)], START, at(29));
    expect(offsets(times)).toEqual([0, 29]);
    expect(times.late).toBe(4);
    expect(leftText(times.left)).toBe("4분 지남");
  });

  it("is over once the last cue has run its length", () => {
    const times = cueTimes([cue(25, at(0)), cue(5, at(25))], START, at(50));
    expect(times.rows[1].state).toBe("past");
    expect(times.end).toBe(at(30));
    expect(times.late).toBe(0);
  });

  it("does not run a finished cue again when it is dragged below the running one", () => {
    const times = cueTimes([cue(5, at(25)), cue(25, at(0))], START, at(26));
    expect(times.current).toBe(0);
    expect(offsets(times)).toEqual([25, 30]);
  });

  it("counts up the minute that is not over yet", () => {
    expect(leftText(23.2 * 60_000)).toBe("24분 남음");
    expect(leftText(0)).toBe("1분 지남");
  });

  it("moves a cue to its new place", () => {
    const list = ["a", "b", "c"].map((cueId) => ({ cueId }));
    expect(reordered(list, "a", 2).map((one) => one.cueId)).toEqual(["b", "c", "a"]);
    expect(reordered(list, "c", 0).map((one) => one.cueId)).toEqual(["c", "a", "b"]);
  });
});
