import { describe, expect, it } from "vitest";
import {
  addMonths,
  barPart,
  byDateTime,
  byTimeOn,
  clockText,
  covers,
  dayLabel,
  inPeriod,
  leadTime,
  longDate,
  monthDay,
  monthGrid,
  myTaskGroups,
  overdue,
  periodText,
  pickedRange,
  scheduleProblem,
  scheduleText,
  TASK_TIMES,
  timeOn,
  weekEnd,
  weekLanes,
} from "./taskMonth";

const task = (startDate: string | null, dueDate: string | null, status: "TODO" | "DOING" | "DONE" | "CANCELLED" = "TODO") => ({ startDate, dueDate, status });

describe("task month (#475)", () => {
  it("lays a month out as six weeks from Sunday", () => {
    const days = monthGrid({ year: 2027, month: 1 });
    expect(days).toHaveLength(42);
    expect(days[0]).toBe("2026-12-27"); // 2027-01-01 is a Friday
    expect(days[5]).toBe("2027-01-01");
    expect(dayLabel("2027-01-22")).toBe("1월 22일 (금)");
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
  });

  it("puts a task on its start through due days, as one bar", () => {
    const range = task("2027-01-10", "2027-01-12");
    expect(["2027-01-09", "2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13"].map((date) => covers(range, date))).toEqual([false, true, true, true, false]);
    expect(barPart(range, "2027-01-10")).toBe("start");
    expect(barPart(range, "2027-01-11")).toBe("middle");
    expect(barPart(range, "2027-01-12")).toBe("end");
    const single = task(null, "2027-01-15");
    expect(covers(single, "2027-01-15")).toBe(true);
    expect(barPart(single, "2027-01-15")).toBe("single");
    expect(covers(task(null, null), "2027-01-15")).toBe(false);
    expect(periodText(range)).toBe("1/10–1/12");
    expect(periodText(single)).toBe("~1/15");
  });

  it("marks past-due open tasks, the event period and a picked range", () => {
    expect(overdue(task(null, "2027-01-09"), "2027-01-10")).toBe(true);
    expect(overdue(task(null, "2027-01-09", "DONE"), "2027-01-10")).toBe(false);
    expect(overdue(task(null, "2027-01-10"), "2027-01-10")).toBe(false);
    expect(inPeriod("2027-01-23", { startDate: "2027-01-22", endDate: "2027-01-24" })).toBe(true);
    expect(inPeriod("2027-01-25", { startDate: "2027-01-22", endDate: "2027-01-24" })).toBe(false);
    expect(pickedRange("2027-01-14", "2027-01-11")).toEqual({ startDate: "2027-01-11", dueDate: "2027-01-14" });
  });
});

describe("week rows (#475)", () => {
  it("keeps a multi-day task on one row across the week", async () => {
    const { monthGrid, weekLanes } = await import("./taskMonth");
    const week = monthGrid({ year: 2027, month: 1 }).slice(14, 21); // 1/10 – 1/16
    const lanes = weekLanes(week, [
      { taskId: "rooms", startDate: "2027-01-11", dueDate: "2027-01-15" },
      { taskId: "cars", startDate: "2027-01-14", dueDate: "2027-01-19" },
      { taskId: "badge", startDate: null, dueDate: "2027-01-16" },
      { taskId: "later", startDate: null, dueDate: "2027-01-30" },
    ]);
    expect(lanes.get("rooms")).toBe(0);
    expect(lanes.get("cars")).toBe(1);
    // Free again on the 16th: row 0 is reused.
    expect(lanes.get("badge")).toBe(0);
    expect(lanes.has("later")).toBe(false);
  });
});

const timed = (taskId: string, startDate: string | null, dueDate: string | null, startTime: string | null, dueTime: string | null) => ({
  taskId,
  startDate,
  dueDate,
  startTime,
  dueTime,
});

describe("task times (#833)", () => {
  it("offers every 10 minutes of the day", () => {
    expect(TASK_TIMES).toHaveLength(144);
    expect(TASK_TIMES.slice(0, 3)).toEqual(["00:00", "00:10", "00:20"]);
    expect(TASK_TIMES.at(-1)).toBe("23:50");
    expect(TASK_TIMES.every((time) => /^\d{2}:[0-5]0$/.test(time))).toBe(true);
  });

  it("shows a one-day task's start time, else its due time; a longer task its start and due times on those days", () => {
    expect(timeOn(timed("a", null, "2027-01-10", null, "14:00"), "2027-01-10")).toBe("14:00");
    expect(timeOn(timed("a", "2027-01-10", "2027-01-10", "09:30", "14:00"), "2027-01-10")).toBe("09:30");
    expect(timeOn(timed("a", null, "2027-01-10", null, null), "2027-01-10")).toBeNull();
    const range = timed("a", "2027-01-10", "2027-01-12", "09:00", "18:00");
    expect(["2027-01-10", "2027-01-11", "2027-01-12"].map((date) => timeOn(range, date))).toEqual(["09:00", null, "18:00"]);
    expect(leadTime(range)).toBe("09:00");
    expect(leadTime(timed("a", "2027-01-10", "2027-01-12", null, "18:00"))).toBeNull();
    expect(leadTime(timed("a", null, null, null, null))).toBeNull();
  });

  it("orders a day all-day first, then by time, and the list by start day then time", () => {
    const late = timed("late", null, "2027-01-10", null, "14:00");
    const early = timed("early", null, "2027-01-10", "09:00", null);
    const allDay = timed("allday", null, "2027-01-10", null, null);
    const before = timed("before", null, "2027-01-09", null, "23:50");
    const undated = timed("undated", null, null, null, null);
    expect(byTimeOn([late, early, allDay], "2027-01-10").map((task) => task.taskId)).toEqual(["allday", "early", "late"]);
    expect(byDateTime([undated, late, early, allDay, before]).map((task) => task.taskId)).toEqual(["before", "allday", "early", "late", "undated"]);
  });

  it("stacks one-day tasks in a week by time", () => {
    const week = ["2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16"];
    const lanes = weekLanes(week, [timed("late", null, "2027-01-11", "15:00", null), timed("early", null, "2027-01-11", "08:00", null)]);
    expect(lanes.get("early")).toBe(0);
    expect(lanes.get("late")).toBe(1);
  });

  it("names the field the server would reject", () => {
    const ok = { startDate: "2027-01-10", dueDate: "2027-01-10", startTime: "09:00", dueTime: "09:00" };
    expect(scheduleProblem(ok)).toBeNull();
    expect(scheduleProblem({ ...ok, startTime: "09:10" })).toBe("dueTime");
    expect(scheduleProblem({ ...ok, dueDate: "2027-01-11", startTime: "20:00" })).toBeNull();
    expect(scheduleProblem({ ...ok, startDate: null })).toBe("startTime");
    expect(scheduleProblem({ startDate: null, dueDate: null, startTime: null, dueTime: "10:00" })).toBe("dueTime");
    expect(scheduleProblem({ ...ok, startDate: "2027-01-11" })).toBe("dueDate");
  });

  it("writes the period with its times for the detail", () => {
    expect(scheduleText(timed("a", "2027-01-10", "2027-01-15", "09:00", "18:00"))).toBe("1/10 09:00–1/15 18:00");
    expect(scheduleText(timed("a", "2027-01-15", "2027-01-15", "09:00", "14:00"))).toBe("1/15 09:00–14:00");
    expect(scheduleText(timed("a", null, "2027-01-15", null, "14:00"))).toBe("~1/15 14:00");
    expect(scheduleText(timed("a", null, "2027-01-15", null, null))).toBe("~1/15");
  });
});

describe("schedule chips (#833)", () => {
  it("writes dates and 12-hour times like a calendar app", () => {
    expect(longDate("2027-01-12")).toBe("2027년 1월 12일");
    expect(monthDay("2027-01-12")).toBe("1월 12일");
    expect(clockText("10:00")).toBe("오전 10:00");
    expect(clockText("14:30")).toBe("오후 2:30");
    expect(clockText("00:00")).toBe("오전 12:00");
    expect(clockText("12:00")).toBe("오후 12:00");
  });
});

describe("my tasks (#1139)", () => {
  const mine = [{ userId: "me" }];
  const item = (taskId: string, dueDate: string | null, status: "TODO" | "DOING" | "DONE" | "CANCELLED" = "TODO", assignees = mine) => ({
    taskId,
    startDate: null,
    dueDate,
    status,
    assignees,
  });

  it("ends the Sunday-first week on Saturday", () => {
    expect(weekEnd("2027-01-10")).toBe("2027-01-16"); // Sunday
    expect(weekEnd("2027-01-13")).toBe("2027-01-16");
    expect(weekEnd("2027-01-16")).toBe("2027-01-16"); // Saturday
  });

  it("groups open tasks I hold as overdue, this week, later, undated", () => {
    const groups = myTaskGroups(
      [
        item("later", "2027-01-20"),
        item("undated", null),
        item("week-b", "2027-01-16"),
        item("week-a", "2027-01-13", "DOING"),
        item("late", "2027-01-12"),
        item("done", "2027-01-12", "DONE"),
        item("cancelled", "2027-01-12", "CANCELLED"),
        item("others", "2027-01-12", "TODO", [{ userId: "you" }]),
        item("nobody", "2027-01-12", "TODO", []),
      ],
      "me",
      "2027-01-13",
    );
    expect(groups.map((group) => [group.key, group.tasks.map((t) => t.taskId)])).toEqual([
      ["overdue", ["late"]],
      ["week", ["week-a", "week-b"]],
      ["later", ["later"]],
      ["undated", ["undated"]],
    ]);
  });

  it("counts secondary assignees too and drops empty groups", () => {
    const groups = myTaskGroups([item("a", "2027-01-13", "TODO", [{ userId: "you" }, { userId: "me" }])], "me", "2027-01-13");
    expect(groups.map((group) => group.key)).toEqual(["week"]);
    expect(myTaskGroups([], "me", "2027-01-13")).toEqual([]);
  });
});
