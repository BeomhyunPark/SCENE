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
});
