import { describe, expect, it } from "vitest";
import { eventDateRange, formatPublishedAt, lifecycleTone, readAtLabel } from "./eventFormat";

describe("eventDateRange", () => {
  it("writes a range the way Figma S13 does", () => {
    expect(eventDateRange({ startDate: "2026-11-07", endDate: "2026-11-08" })).toBe("2026. 11. 7–8");
    expect(eventDateRange({ startDate: "2026-07-30", endDate: "2026-08-02" })).toBe("2026. 7. 30 – 8. 2");
    expect(eventDateRange({ startDate: "2026-12-30", endDate: "2027-01-02" })).toBe("2026. 12. 30 – 2027. 1. 2");
  });

  it("shows one date once and nothing without dates", () => {
    expect(eventDateRange({ startDate: "2026-12-24", endDate: "2026-12-24" })).toBe("2026. 12. 24");
    expect(eventDateRange({ startDate: "2026-12-24", endDate: null })).toBe("2026. 12. 24");
    expect(eventDateRange({ startDate: null, endDate: "2026-12-24" })).toBe("2026. 12. 24");
    expect(eventDateRange({ startDate: null, endDate: null })).toBe("");
  });
});

describe("lifecycleTone", () => {
  it("tells live, preparing and ended events apart", () => {
    expect(lifecycleTone("ACTIVE")).toBe("success");
    expect(lifecycleTone("DRAFT")).toBe("brand");
    expect(lifecycleTone("ENDED")).toBe("neutral");
    expect(lifecycleTone("ARCHIVED")).toBe("neutral");
  });
});

describe("formatPublishedAt (#656)", () => {
  it("writes month, day and time in Korea time", () => {
    expect(formatPublishedAt("2027-01-22T10:10:00Z")).toBe("1월 22일 19:10");
  });

  it("adds the year only for a record from another year than now", () => {
    const now = new Date("2027-01-03T00:00:00Z");
    expect(formatPublishedAt("2027-01-02T14:46:00Z", now)).toBe("1월 2일 23:46");
    expect(formatPublishedAt("2026-12-04T14:46:00Z", now)).toBe("2026년 12월 4일 23:46");
  });
});

describe("readAtLabel (#656)", () => {
  it("says the clock time the screen read, after midnight as 00", () => {
    const at = new Date(2026, 11, 7, 0, 2, 6).getTime();
    expect(readAtLabel(at)).toBe("00:02 기준");
  });
});
