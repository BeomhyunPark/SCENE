import { describe, expect, it } from "vitest";
import { templateDueDate } from "./dueDate";

describe("template due date (DEC-127)", () => {
  it("counts back from the first day, across months and years", () => {
    expect(templateDueDate("2027-07-20", 30, "2027-01-01")).toBe("2027-06-20");
    expect(templateDueDate("2027-03-01", 1, "2027-01-01")).toBe("2027-02-28");
    expect(templateDueDate("2027-01-10", 60, "2026-10-01")).toBe("2026-11-11");
  });

  it("never gives a day already gone", () => {
    expect(templateDueDate("2027-01-10", 60, "2027-01-02")).toBe("2027-01-02");
  });

  it("gives none without a start date", () => {
    expect(templateDueDate(null, 30, "2027-01-01")).toBeNull();
  });
});
