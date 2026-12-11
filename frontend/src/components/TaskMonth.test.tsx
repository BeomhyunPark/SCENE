import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { TaskAssignee, TaskListItem } from "../api/tasks";
import { TaskMonth } from "./TaskMonth";
import { OWNER_COLORS, ownerColors, taskOwnerColor } from "./taskOwnerColor";

const kim: TaskAssignee = { userId: "user-kim", displayName: "김하나", primary: true };
const lee: TaskAssignee = { userId: "user-lee", displayName: "이둘", primary: true };

function task(taskId: string, title: string, dueDate: string, assignees: TaskAssignee[], status: TaskListItem["status"] = "TODO"): TaskListItem {
  return { taskId, title, status, assignees, checklist: { done: 0, total: 0 }, version: 0, startDate: null, dueDate, startTime: null, dueTime: null, starred: false };
}

describe("담당자 색 (#936)", () => {
  it("gives up to eight operators different colours, the same ones whatever the order", () => {
    const ids = Array.from({ length: OWNER_COLORS }, (_, index) => `user-${index}`);
    const colors = ownerColors(ids);
    expect(new Set(colors.values()).size).toBe(OWNER_COLORS);
    expect(ownerColors([...ids].reverse())).toEqual(colors);
    for (const color of colors.values()) expect(color).toBeGreaterThanOrEqual(1);
  });

  it("keeps the others' colours when an operator joins", () => {
    const before = ownerColors(["user-a", "user-b", "user-c"]);
    const after = ownerColors(["user-a", "user-b", "user-c", "user-d"]);
    // A newcomer only moves someone whose own slot it takes; here it takes a free one.
    const moved = ["user-a", "user-b", "user-c"].filter((id) => before.get(id) !== after.get(id));
    expect(moved.length).toBeLessThanOrEqual(1);
  });

  it("colours a task by its 주 담당자 only, and none without one", () => {
    const colors = ownerColors(["user-kim", "user-lee"]);
    const secondaryOnly = task("t", "부담당만", "2027-01-12", [{ ...lee, primary: false }]);
    expect(taskOwnerColor(task("t", "김", "2027-01-12", [kim, { ...lee, primary: false }]), colors)).toBe(colors.get("user-kim"));
    expect(taskOwnerColor(secondaryOnly, colors)).toBeNull();
    expect(taskOwnerColor(task("t", "없음", "2027-01-12", []), colors)).toBeNull();
  });
});

describe("TaskMonth 담당자 색 (#936)", () => {
  const tasks = [
    task("a", "차량 배차표", "2027-01-12", [kim]),
    task("b", "숙소 배정", "2027-01-13", [lee]),
    task("c", "안내문 출력", "2027-01-14", []),
    task("d", "끝난 일", "2027-01-15", [kim], "DONE"),
    task("e", "다음 달 일", "2027-02-10", [{ userId: "user-park", displayName: "박셋", primary: true }]),
  ];

  function renderMonth(wide: boolean) {
    return render(
      <TaskMonth
        tasks={tasks}
        period={{ startDate: "2027-01-22", endDate: "2027-01-24" }}
        today="2027-01-05"
        wide={wide}
        onOpen={() => {}}
        operatorIds={["user-kim", "user-lee", "user-park"]}
      />,
    );
  }

  it("paints each bar in its 주 담당자's colour and grey without one, on the grid and the phone list", () => {
    const colors = ownerColors(["user-kim", "user-lee", "user-park"]);
    for (const wide of [true, false]) {
      const { unmount } = renderMonth(wide);
      expect(screen.getByRole("button", { name: "차량 배차표" })).toHaveClass(`task-month__task--owner-${colors.get("user-kim")}`);
      expect(screen.getByRole("button", { name: "숙소 배정" })).toHaveClass(`task-month__task--owner-${colors.get("user-lee")}`);
      expect(screen.getByRole("button", { name: "안내문 출력" })).toHaveClass("task-month__task--unowned");
      expect(screen.getByRole("button", { name: "끝난 일" })).toHaveClass("task-month__task--closed");
      unmount();
    }
  });

  it("names this month's 주 담당자 in the legend, then 담당자 없음 and 행사 기간", () => {
    renderMonth(true);
    const legend = screen.getByRole("list", { name: "범례" });
    expect(within(legend).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["김하나", "이둘", "담당자 없음", "행사 기간"]);
  });

  it("draws the 행사 기간 swatch as a plain box, and bars never in the event tint", () => {
    const css = readFileSync("src/components/TaskMonth.css", "utf8");
    const swatch = /\.task-month__swatch\s*{([^}]*)}/s.exec(css)?.[1] ?? "";
    expect(swatch).toMatch(/background:\s*var\(--color-bg-brand-subtle\)/);
    expect(swatch).not.toMatch(/box-shadow/);
    const bar = /\.task-month__task\s*{([^}]*)}/s.exec(css)?.[1] ?? "";
    expect(bar).not.toMatch(/brand-subtle/);
  });

  it("has a style and a light and dark token pair for every owner colour", () => {
    const css = readFileSync("src/components/TaskMonth.css", "utf8");
    const tokens = readFileSync("src/styles/tokens.css", "utf8");
    for (let color = 1; color <= OWNER_COLORS; color += 1) {
      expect(css).toContain(`.task-month__task--owner-${color} {`);
      expect(tokens.match(new RegExp(`--color-task-owner-${color}-bg:`, "g"))).toHaveLength(2);
    }
    expect(css).not.toContain(`--owner-${OWNER_COLORS + 1}`);
  });
});
