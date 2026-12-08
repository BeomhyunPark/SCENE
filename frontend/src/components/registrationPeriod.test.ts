import { describe, expect, it } from "vitest";
import { formatPeriodTime, fromLocalInput, pastEndDate, periodSummary, toLocalInput } from "./registrationPeriod";

describe("registration period times (DEC-095)", () => {
  it("reads +09:00 times in Korea time whatever the offset", () => {
    expect(formatPeriodTime("2026-12-15T09:00:00+09:00")).toBe("12월 15일 (화) 오전 9:00");
    expect(formatPeriodTime("2026-12-15T00:00:00Z")).toBe("12월 15일 (화) 오전 9:00");
    expect(formatPeriodTime("2026-12-15T13:30:00+09:00")).toBe("12월 15일 (화) 오후 1:30");
    expect(formatPeriodTime("2026-12-15T12:00:00+09:00")).toBe("12월 15일 (화) 오후 12:00");
    expect(formatPeriodTime("not a time")).toBe("");
  });

  it("says midnight as 밤 12:00 of the day before", () => {
    expect(formatPeriodTime("2027-02-01T00:00:00+09:00")).toBe("1월 31일 (일) 밤 12:00");
  });

  it("goes to and from the datetime-local value as Korea time", () => {
    expect(toLocalInput("2026-12-15T00:00:00Z")).toBe("2026-12-15T09:00");
    expect(toLocalInput(null)).toBe("");
    expect(fromLocalInput("2026-12-15T09:00")).toBe("2026-12-15T09:00:00+09:00");
    expect(fromLocalInput("")).toBeNull();
  });

  it("summarizes one line", () => {
    expect(periodSummary("2026-12-15T09:00:00+09:00", "2027-02-01T00:00:00+09:00")).toBe(
      "12월 15일 (화) 오전 9:00 – 1월 31일 (일) 밤 12:00",
    );
    expect(periodSummary("2026-12-15T09:00:00+09:00", null)).toBe("12월 15일 (화) 오전 9:00부터");
    expect(periodSummary(null, "2027-02-01T00:00:00+09:00")).toBe("1월 31일 (일) 밤 12:00까지");
    expect(periodSummary(null, null)).toBe("정하지 않음");
  });
});

describe("event end date (DEC-109)", () => {
  it("passes at midnight in Korea after the last day", () => {
    expect(pastEndDate("2027-01-31", new Date("2027-01-31T14:59:59Z"))).toBe(false);
    expect(pastEndDate("2027-01-31", new Date("2027-01-31T15:00:00Z"))).toBe(true);
    expect(pastEndDate(null, new Date("2030-01-01T00:00:00Z"))).toBe(false);
  });
});
