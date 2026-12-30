import { describe, expect, it } from "vitest";
import type { PlanForm, PlanInfo, PlanTask } from "../../api/eventPlan";
import { comingStart, dayWords, nameFor, planDays, planForm, restore, sameWeekdays, scheduleItem, taskDue } from "./planDraft";

const info: PlanInfo = { name: "2026 여름캠프", eventType: "CAMP", startDate: "2026-08-06", days: 3, place: "", purpose: "", audience: "", budgetWon: null };
const task = (daysBefore: number | null): PlanTask => ({ title: "버스 예약", note: null, daysBefore, page: null });
const row = (day: number) => ({ day, startTime: "10:00", endTime: null, title: "예배", place: null, note: null, category: "WORSHIP" as const, page: null });

describe("the days of a plan", () => {
  it("offers the same weekdays of the year to come for a plan already held", () => {
    expect(comingStart(info, "2026-12-30")).toBe("");
    expect(sameWeekdays(info, "2026-12-30")).toBe("2027-08-05");
    expect(dayWords("2026-08-06", "long")).toBe("8월 6일 목요일");
    expect(dayWords("2027-08-05", "short")).toBe("8월 5일(목)");
    // Two years old, or held just now.
    expect(sameWeekdays({ ...info, startDate: "2025-08-07" }, "2026-12-30")).toBe("2027-08-05");
    expect(sameWeekdays(info, "2026-08-07")).toBe("2027-08-05");
  });

  it("takes a day still to come as it is, and asks when there is none", () => {
    expect(comingStart(info, "2026-08-06")).toBe("2026-08-06");
    expect(sameWeekdays(info, "2026-08-06")).toBeNull();
    expect(comingStart({ ...info, startDate: null }, "2026-08-06")).toBe("");
    expect(sameWeekdays({ ...info, startDate: null }, "2026-08-06")).toBeNull();
  });

  it("moves the year of the name along", () => {
    expect(nameFor(info, "2027-08-05")).toBe("2027 여름캠프");
    expect(nameFor(info, "")).toBe("2026 여름캠프");
    expect(nameFor({ ...info, name: "제12회 여름캠프" }, "2027-08-05")).toBe("제12회 여름캠프");
  });

  it("counts the days from the timetable when the plan does not say", () => {
    const read = { info: { ...info, days: 0 }, rows: [row(1), row(2)], tasks: [], questions: 0, form: null };
    expect(planDays(read)).toBe(2);
    expect(planDays({ ...read, info })).toBe(3);
    expect(planDays({ ...read, rows: [] })).toBe(1);
  });

  it("dates a task from the first day, and leaves a date already past open", () => {
    expect(taskDue(task(42), "2027-08-05", "2026-12-30")).toBe("2027-06-24");
    expect(taskDue(task(-10), "2027-08-05", "2026-12-30")).toBe("2027-08-15");
    expect(taskDue(task(42), "2027-01-20", "2026-12-30")).toBeNull();
    expect(taskDue(task(null), "2027-08-05", "2026-12-30")).toBeNull();
    expect(taskDue(task(42), "", "2026-12-30")).toBeNull();
  });
});

describe("what was read", () => {
  it("gets its names back wherever they stand", () => {
    const labels = { names: ["한지훈"], contacts: ["010-1234-5678"] };
    expect(restore({ title: "예배", note: "[이름1] 목사", options: ["[이름1]조"], when: null, page: 2 }, labels)).toEqual({
      title: "예배",
      note: "한지훈 목사",
      options: ["한지훈조"],
      when: null,
      page: 2,
    });
    expect(restore("문의 [연락처1]", labels)).toBe("문의 010-1234-5678");
  });

  it("puts the note into the item's description, and no empty one", () => {
    expect(scheduleItem({ ...row(1), note: "강사 한지훈" }, "10:00")).toMatchObject({ day: 1, startTime: "10:00", description: "강사 한지훈" });
    expect(scheduleItem(row(1), "10:00")).not.toHaveProperty("description");
  });

  it("asks 학년, 나이 or 또래 as the plan did, and keeps another word as its own question", () => {
    const form = (label: string): PlanForm => ({
      notice: "",
      page: 1,
      questions: [{ number: 1, label, description: "", type: "SHORT_TEXT", required: true, options: [], allowOther: false, use: "COHORT", transport: [], when: null }],
    });
    const cohort = (label: string) => planForm(form(label), "RETREAT");
    expect(cohort("학년").words.cohort).toBe("GRADE");
    expect(cohort("연령대").words.cohort).toBe("AGE");
    expect(cohort("출생연도").words.cohort).toBe("COHORT");
    expect(cohort("신급").form.questions[0]!.use).toBeNull();
    expect(cohort("신급").words.cohort).toBe("COHORT");
    expect(planForm({ ...form("학년"), questions: [] }, "BIBLE_SCHOOL").words.cohort).toBe("AGE");
  });
});
