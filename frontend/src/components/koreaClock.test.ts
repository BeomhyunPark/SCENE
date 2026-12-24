import { describe, expect, it } from "vitest";
import { clockIn, fromLocalGrid, koreaDays, onLocalGrid, otherClock } from "./koreaClock";

const PHNOM_PENH = "Asia/Phnom_Penh";

describe("koreaClock (#1411)", () => {
  it("reads an instant on either clock", () => {
    expect(clockIn("2027-02-01T05:00:00+09:00", "Asia/Seoul")).toBe("05:00");
    expect(clockIn("2027-02-01T05:00:00+09:00", PHNOM_PENH)).toBe("03:00");
  });

  it("gives a move on a border day the other country's clock", () => {
    const items = [
      { day: 1, koreaTime: true, startsAt: "2027-02-01T05:00:00+09:00", category: "MOVE" },
      { day: 1, koreaTime: false, startsAt: "2027-02-01T12:00:00+07:00", category: "MOVE" },
      { day: 1, koreaTime: false, startsAt: "2027-02-01T18:00:00+07:00", category: "MEAL" },
      { day: 2, koreaTime: false, startsAt: "2027-02-02T09:00:00+07:00", category: "MOVE" },
    ];
    const crossing = koreaDays(items);
    expect(otherClock(items[0], PHNOM_PENH, crossing)).toBe("현지 03:00");
    expect(otherClock(items[1], PHNOM_PENH, crossing)).toBe("한국 14:00");
    expect(otherClock(items[2], PHNOM_PENH, crossing)).toBeNull();
    expect(otherClock(items[3], PHNOM_PENH, crossing)).toBeNull();
  });

  it("shows nothing more for an event in Korea", () => {
    const item = { day: 1, koreaTime: false, startsAt: "2027-02-01T05:00:00+09:00", category: "MOVE" };
    expect(otherClock(item, "Asia/Seoul", new Set([1]))).toBeNull();
  });
});

describe("otherClock across a date line (#1411)", () => {
  it("says when the other clock is on another day", () => {
    const leave = { day: 1, koreaTime: true, startsAt: "2027-02-01T10:00:00+09:00", category: "MOVE" };
    expect(otherClock(leave, "America/Los_Angeles", new Set([1]))).toBe("현지 전날 17:00");
    const late = { day: 1, koreaTime: false, startsAt: "2027-02-01T23:30:00+07:00", category: "MOVE" };
    expect(otherClock(late, PHNOM_PENH, new Set([1]))).toBe("한국 다음 날 01:30");
  });

  it("shows both clocks on any item in Korea time", () => {
    const meet = { day: 1, koreaTime: true, startsAt: "2027-02-01T02:30:00+09:00", category: "OTHER" };
    expect(otherClock(meet, PHNOM_PENH, new Set([1]))).toBe("현지 00:30");
  });
});

describe("onLocalGrid (#1411)", () => {
  const row = (startTime: string, endTime: string | null, koreaTime = true) => ({ koreaTime, startTime, endTime, endsNextDay: false });

  it("puts a Korea-time item at its local hour, so it sorts with the local items", () => {
    const placed = onLocalGrid(row("09:00", "10:00"), PHNOM_PENH, "2027-02-01");
    expect([placed.startTime, placed.endTime]).toEqual(["07:00", "08:00"]);
    expect(placed.wall.startTime).toBe("09:00");
    expect(onLocalGrid(row("08:00", null, false), PHNOM_PENH, "2027-02-01").startTime).toBe("08:00");
    expect(onLocalGrid(row("09:00", null), "Asia/Seoul", "2027-02-01").startTime).toBe("09:00");
  });

  it("starts the column when the Korea time is still the day before there", () => {
    const placed = onLocalGrid(row("01:00", "02:30"), PHNOM_PENH, "2027-02-01");
    expect([placed.startTime, placed.endTime]).toEqual(["00:00", "01:30"]);
  });

  it("turns a dragged local minute back into Korea's clock", () => {
    expect(fromLocalGrid(7 * 60, true, PHNOM_PENH, "2027-02-01")).toBe(9 * 60);
    expect(fromLocalGrid(7 * 60, false, PHNOM_PENH, "2027-02-01")).toBe(7 * 60);
  });
});
