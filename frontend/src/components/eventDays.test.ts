import { describe, expect, it } from "vitest";
import { apartDateRange, apartKoreanDates, apartPeriod, consecutive, dayChipLabels, eventDays, periodOf, rangeDays, toggleDay } from "./eventDays";
import { eventContext, eventDateRange } from "./eventFormat";
import { eventPeriod } from "./apply/eventPeriod";

const APART = ["2027-01-09", "2027-01-10", "2027-01-17"];

describe("띄엄띄엄 날짜 (#1324)", () => {
  it("adds a day apart and takes a picked day out", () => {
    const days = toggleDay(rangeDays("2027-01-09", "2027-01-10"), "2027-01-17");
    expect(days).toEqual(APART);
    expect(periodOf(days)).toEqual({ startDate: "2027-01-09", endDate: "2027-01-17", dates: APART });
    expect(toggleDay(days, "2027-01-17")).toEqual(["2027-01-09", "2027-01-10"]);
    expect(periodOf(toggleDay(days, "2027-01-17"))?.dates).toBeNull();
    expect(toggleDay(["2027-01-09"], "2027-01-09")).toEqual(["2027-01-09"]);
  });

  it("keeps every day of a period as a plain period", () => {
    expect(rangeDays("2027-02-25", "2027-02-27")).toEqual(["2027-02-25", "2027-02-26", "2027-02-27"]);
    expect(consecutive(rangeDays("2027-02-25", "2027-02-27"))).toBe(true);
    expect(eventDays({ startDate: "2027-02-25", endDate: "2027-02-27", dates: null })).toHaveLength(3);
    expect(eventDays({ startDate: "2027-01-09", endDate: "2027-01-17", dates: APART })).toEqual(APART);
    expect(eventDateRange({ startDate: "2027-02-25", endDate: "2027-02-27" })).toBe("2027. 2. 25–27");
  });

  it("writes days apart in each place a period shows", () => {
    expect(apartDateRange(APART)).toBe("2027. 1. 9–10, 17");
    expect(apartDateRange(["2027-01-30", "2027-01-31", "2027-02-06"])).toBe("2027. 1. 30–31, 2. 6");
    expect(apartPeriod(APART)).toBe("1월 9일 (토) – 10일 (일), 17일 (일)");
    expect(apartKoreanDates(APART)).toBe("2027년 1월 9일 – 10일, 17일");
    expect(dayChipLabels(APART)).toEqual(["1월 9일 (토)", "10일 (일)", "17일 (일)"]);
    expect(eventDateRange({ startDate: "2027-01-09", endDate: "2027-01-17", dates: APART })).toBe("2027. 1. 9–10, 17");
    expect(eventContext({ startDate: "2027-01-09", endDate: "2027-01-17", dates: APART, place: "본당" })).toBe(
      "2027년 1월 9일 – 10일, 17일 · 본당",
    );
    expect(eventPeriod("2027-01-09", "2027-01-17", APART)).toBe("1월 9일 (토) – 10일 (일), 17일 (일)");
  });
});
