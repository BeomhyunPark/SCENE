import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NameTagCard } from "./NameTagCard";
import { createElement, emptyTemplate } from "./template";

describe("시간표 블록", () => {
  it("draws a plain table: no bottom date row, items without their own borders, every line the same thin solid line", () => {
    const t = emptyTemplate();
    const tt = createElement("timetable", t.card);
    const timetable = {
      days: [
        { day: 1, label: "1/28(목)" },
        { day: 2, label: "1/29(금)" },
      ],
      items: [
        { day: 1, startTime: "09:00", endTime: "10:30", endsNextDay: false, title: "오전 강의" },
        { day: 2, startTime: "11:30", endTime: "12:30", endsNextDay: false, title: "특강 A" },
        { day: 2, startTime: "11:30", endTime: "12:30", endsNextDay: false, title: "특강 B" },
      ],
    };
    const { container } = render(<NameTagCard template={t} side={{ background: "#fff", elements: [tt] }} values={null} timetable={timetable} />);
    expect(container.querySelectorAll(".ntc-tt__head")).toHaveLength(1);
    // 09:00–13:00 only: empty hours cut.
    expect([...container.querySelectorAll(".ntc-tt__hour")].map((h) => h.textContent)).toEqual(["09:00", "10:00", "11:00", "12:00"]);
    const blocks = [...container.querySelectorAll<HTMLElement>(".ntc-tt__block")];
    expect(blocks).toHaveLength(3);
    for (const block of blocks) expect(block.style.border).toBe("");
    const lines = [...container.querySelectorAll<HTMLElement>(".ntc-tt__body > div:not([class])")];
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.style.background).toMatch(/#999999|rgb\(153, 153, 153\)/);
      expect([line.style.width, line.style.height]).toContain("0.1mm");
    }
  });

  it("paints the cells, the date row and the lines in the colours the operator chose", () => {
    const t = emptyTemplate();
    const tt = { ...createElement("timetable", t.card), fill: "#fde2e4", headFill: "#1f2a5a", headColor: "#ffffff", stroke: "#333333", color: "#222222" } as const;
    const timetable = { days: [{ day: 1, label: "1/28(목)" }], items: [{ day: 1, startTime: "09:00", endTime: "10:00", endsNextDay: false, title: "아침" }] };
    const { container } = render(<NameTagCard template={t} side={{ background: "#fff", elements: [tt] }} values={null} timetable={timetable} />);
    expect(container.querySelector<HTMLElement>(".ntc-tt__block")!.style.background).toMatch(/#fde2e4|rgb\(253, 226, 228\)/);
    expect(container.querySelector<HTMLElement>(".ntc-tt__head")!.style.background).toMatch(/#1f2a5a|rgb\(31, 42, 90\)/);
    expect(container.querySelector<HTMLElement>(".ntc-tt__head")!.style.color).toMatch(/#ffffff|rgb\(255, 255, 255\)/);
    for (const line of container.querySelectorAll<HTMLElement>(".ntc-tt__body > div:not([class])")) {
      expect(line.style.background).toMatch(/#333333|rgb\(51, 51, 51\)/);
    }
  });
});
