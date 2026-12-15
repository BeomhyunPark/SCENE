import { describe, expect, it } from "vitest";
import { formatPeriodTime, fromLocalInput, pastEndDate, periodSummary, toLocalInput, zoneOfOffset } from "./registrationPeriod";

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

describe("an event abroad (DEC-131)", () => {
  const zone = "Asia/Phnom_Penh";

  it("shows and reads the period in the event zone", () => {
    expect(formatPeriodTime("2026-12-15T09:00:00+09:00", zone)).toBe("12월 15일 (화) 오전 7:00");
    expect(toLocalInput("2026-12-15T09:00:00+09:00", zone)).toBe("2026-12-15T07:00");
    expect(fromLocalInput("2026-12-15T07:00", zone)).toBe("2026-12-15T07:00:00+07:00");
    expect(fromLocalInput("2027-07-01T09:00", "America/Los_Angeles")).toBe("2027-07-01T09:00:00-07:00");
    expect(periodSummary(null, "2027-02-01T00:00:00+07:00", zone)).toBe("1월 31일 (일) 밤 12:00까지");
  });

  it("passes the end date at midnight in the event zone", () => {
    expect(pastEndDate("2027-01-31", new Date("2027-01-31T15:00:00Z"), zone)).toBe(false);
    expect(pastEndDate("2027-01-31", new Date("2027-01-31T17:00:00Z"), zone)).toBe(true);
  });

  it("reads the zone of a time the server sent from its offset", () => {
    expect(zoneOfOffset("2026-12-15T09:00:00+09:00")).toBe("Asia/Seoul");
    expect(formatPeriodTime("2026-12-15T07:00:00+07:00", zoneOfOffset("2026-12-15T07:00:00+07:00"))).toBe(
      "12월 15일 (화) 오전 7:00",
    );
    expect(formatPeriodTime("2026-12-15T09:00:00-08:00", zoneOfOffset("2026-12-15T09:00:00-08:00"))).toBe(
      "12월 15일 (화) 오전 9:00",
    );
    expect(zoneOfOffset("2026-12-15T00:00:00Z")).toBe("Asia/Seoul");
  });
});
