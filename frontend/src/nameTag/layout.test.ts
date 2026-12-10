import { describe, expect, it } from "vitest";
import { cutLines, gridFor, printPages, slotFor } from "./printLayout";
import { snapMove, snapResize } from "./snap";
import { createElement, emptyTemplate, fill, fitInside, resizeCard, unknownVariables, valuesOf } from "./template";
import { dayLabel, hourLabels, layoutTimetable, timetableFrom, visibleHours } from "./timetableLayout";

describe("timetable layout", () => {
  const days = [
    { day: 1, label: "1/29(목)" },
    { day: 2, label: "1/30(금)" },
  ];

  it("stretches items over their hours and splits a column where items overlap", () => {
    const [first] = layoutTimetable(
      {
        days,
        items: [
          { day: 1, startTime: "07:00", endTime: "08:00", endsNextDay: false, title: "아침" },
          { day: 1, startTime: "14:00", endTime: "16:00", endsNextDay: false, title: "A" },
          { day: 1, startTime: "15:00", endTime: "17:00", endsNextDay: false, title: "B" },
          { day: 1, startTime: "17:00", endTime: null, endsNextDay: false, title: "C" },
        ],
      },
      7,
      27,
    );
    const by = Object.fromEntries(first.blocks.map((b) => [b.title, b]));
    expect(by.아침).toMatchObject({ top: 0, height: 1 / 20, lane: 0, lanes: 1 });
    expect(by.A).toMatchObject({ lane: 0, lanes: 2 });
    expect(by.B).toMatchObject({ lane: 1, lanes: 2 });
    // C starts when A·B end: its own cluster, one hour long.
    expect(by.C).toMatchObject({ lane: 0, lanes: 1, height: 1 / 20 });
  });

  it("puts after-midnight items under the night before and cuts what falls outside the hours", () => {
    const columns = layoutTimetable(
      {
        days,
        items: [
          { day: 1, startTime: "22:00", endTime: "01:00", endsNextDay: true, title: "찬양의 밤" },
          { day: 2, startTime: "00:30", endTime: "02:00", endsNextDay: false, title: "기도회" },
          { day: 2, startTime: "05:00", endTime: "06:00", endsNextDay: false, title: "새벽" },
        ],
      },
      7,
      26,
    );
    expect(columns[0].blocks.map((b) => b.title)).toEqual(["찬양의 밤", "기도회"]);
    const night = columns[0].blocks[0];
    expect(night.top).toBeCloseTo(15 / 19);
    expect(night.height).toBeCloseTo(3 / 19);
    expect(columns[1].blocks).toHaveLength(0);
  });

  it("keeps only items for everyone and labels days like the reference", () => {
    const data = timetableFrom({
      status: "PUBLISHED",
      publishedAt: null,
      days: [{ day: 1, date: "2026-01-29", dayLabel: "" }],
      items: [
        { itemId: "a", day: 1, startTime: "09:00", endTime: null, endsNextDay: false, title: "전체", place: null, audience: "ALL" },
        { itemId: "b", day: 1, startTime: "09:00", endTime: null, endsNextDay: false, title: "운영진", place: null, audience: "STAFF" },
        { itemId: "c", day: 1, startTime: "09:00", endTime: null, endsNextDay: false, title: "조장", place: null, audience: "LEADERS" },
      ],
    });
    expect(data.items.map((i) => i.title)).toEqual(["전체"]);
    expect(data.days[0].label).toBe("1/29(목)");
    expect(dayLabel("2026-01-31")).toBe("1/31(토)");
    expect(hourLabels(23, 26)).toEqual(["23:00", "00:00", "01:00"]);
  });
});

describe("visible hours", () => {
  const days = [{ day: 1, label: "1/28(목)" }];
  it("cuts empty hours at the start and the end so the table fills the box", () => {
    const data = { days, items: [{ day: 1, startTime: "08:30", endTime: "22:00", endsNextDay: false, title: "A" }] };
    expect(visibleHours(data, 7, 26)).toEqual([8, 22]);
    expect(visibleHours({ days, items: [] }, 7, 26)).toEqual([7, 26]);
  });
});

describe("print layout", () => {
  it("fits as many cards as A4 holds, centred", () => {
    expect(gridFor({ widthMm: 105, heightMm: 148 })).toMatchObject({ cols: 2, rows: 2, perPage: 4, offsetX: 0, offsetY: 0.5 });
    expect(gridFor({ widthMm: 90, heightMm: 55 })).toMatchObject({ cols: 2, rows: 5, perPage: 10, offsetX: 15, offsetY: 11 });
    expect(gridFor({ widthMm: 100, heightMm: 70 })).toMatchObject({ cols: 2, rows: 4, perPage: 8 });
  });

  it("puts each back behind its front for a long-edge flip", () => {
    const card = { widthMm: 90, heightMm: 55 };
    const grid = gridFor(card);
    expect(slotFor(0, grid, card, false)).toMatchObject({ col: 0, row: 0, x: 15 });
    expect(slotFor(0, grid, card, true)).toMatchObject({ col: 1, row: 0, x: 105 });
    expect(slotFor(3, grid, card, true)).toMatchObject({ col: 0, row: 1 });
    const pages = printPages(["a", "b", "c", "d", "e"], { widthMm: 105, heightMm: 148 }, true);
    expect(pages.map((p) => `${p.side}:${p.items.map((i) => i.item).join("")}`)).toEqual(["front:abcd", "back:abcd", "front:e", "back:e"]);
    expect(printPages(["a"], card, false)).toHaveLength(1);
    expect(cutLines(grid, card).vertical).toEqual([15, 105, 195]);
  });
});

describe("snap", () => {
  const card = { widthMm: 105, heightMm: 148 };
  it("snaps a centre to the card centre and an edge to another element", () => {
    const moved = snapMove({ x: 32, y: 10, w: 40, h: 10 }, card, []);
    expect(moved.rect.x).toBeCloseTo(32.5);
    expect(moved.guides.x).toEqual([52.5]);
    const nextTo = snapMove({ x: 61, y: 70, w: 10, h: 10 }, card, [{ x: 10, y: 0, w: 50, h: 5 }]);
    expect(nextTo.rect.x).toBe(60);
    expect(snapMove({ x: 20, y: 20, w: 10, h: 10 }, card, []).guides).toEqual({ x: [], y: [] });
  });

  it("snaps only the moving edges when resizing", () => {
    const out = snapResize({ x: 10, y: 10, w: 94, h: 20 }, { left: false, top: false }, card, []);
    expect(out.rect).toMatchObject({ x: 10, w: 95 });
  });
});

describe("template", () => {
  it("fills variables from a participant and leaves roles empty for others", () => {
    const leader = valuesOf({ name: "김하늘", cohort: "94", group: { groupId: "g", name: "11조" }, role: "LEADER" }, "겨울수련회", "드림");
    expect(fill("{조 역할} {이름}", leader)).toBe("11조 조장 김하늘");
    const member = valuesOf({ name: "김", cohort: null, group: { groupId: "g", name: "3조" }, role: null }, "e", "s");
    expect(fill("{조 역할}|{역할}|{또래}", member)).toBe("3조||");
    expect(fill("{주소}", member)).toBe("{주소}");
    expect(unknownVariables("{이름} {주소}")).toEqual(["주소"]);
  });

  it("keeps elements inside the card and pulls them in when the card shrinks", () => {
    const t = emptyTemplate();
    const text = createElement("text", t.card);
    expect(fitInside({ ...text, x: 100 }, t.card).x).toBe(105 - text.w);
    const big = { ...t, front: { ...t.front, elements: [{ ...text, x: 40, w: 60 }] } };
    const small = resizeCard(big, 90, 55);
    expect(small.card).toEqual({ widthMm: 90, heightMm: 55 });
    expect(small.front.elements[0].x + small.front.elements[0].w).toBeLessThanOrEqual(90);
  });
});
