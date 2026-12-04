import { describe, expect, it } from "vitest";
import { eventDateRange, lifecycleTone } from "./eventFormat";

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
