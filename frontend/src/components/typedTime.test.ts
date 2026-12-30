import { describe, expect, it } from "vitest";
import { readTypedTime, timeLabel } from "./typedTime";

describe("readTypedTime", () => {
  it.each([
    ["18:30", ["18:30"]],
    ["1830", ["18:30"]],
    ["오후 6:30", ["18:30"]],
    ["오후6시 30분", ["18:30"]],
    ["6:30 PM", ["18:30"]],
    ["오후 6시 반", ["18:30"]],
    ["오후 630", ["18:30"]],
    ["오전 12:00", ["00:00"]],
    ["오후 12시", ["12:00"]],
    ["0", ["00:00"]],
    ["09:00", ["09:00"]],
    ["9", ["09:00", "21:00"]],
    ["930", ["09:30", "21:30"]],
    ["12", ["12:00", "00:00"]],
  ])("%s", (text, times) => expect(readTypedTime(text)).toEqual(times));

  it.each(["", "ㅇ", "오후", "25:00", "2460", "18:3", "오전 18:30", "6:75", "내일"])("거절: %s", (text) =>
    expect(readTypedTime(text)).toEqual([]),
  );

  it("shows a time the way the screen says it", () => {
    expect(["00:00", "09:05", "12:00", "23:59"].map(timeLabel)).toEqual(["오전 12:00", "오전 9:05", "오후 12:00", "오후 11:59"]);
  });
});
