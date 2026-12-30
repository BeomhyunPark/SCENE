import { describe, expect, it } from "vitest";
import { cutGuides, gridFor, printPages, slotFor } from "./printLayout";
import { snapMove, snapResize } from "./snap";
import { createElement, emptyTemplate, fill, fitInside, parseTemplate, ratioLocked, ratioResize, scaleTo, resizeCard, unknownVariables, valuesOf } from "./template";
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
        { itemId: "a", day: 1, startTime: "09:00", endTime: null, endsNextDay: false, title: "전체", place: null, audience: "ALL", category: "OTHER", description: null, koreaTime: false },
        { itemId: "b", day: 1, startTime: "09:00", endTime: null, endsNextDay: false, title: "운영진", place: null, audience: "STAFF", category: "OTHER", description: null, koreaTime: false },
        { itemId: "c", day: 1, startTime: "09:00", endTime: null, endsNextDay: false, title: "조장", place: null, audience: "LEADERS", category: "OTHER", description: null, koreaTime: false },
      ],
    });
    expect(data.items.map((i) => i.title)).toEqual(["전체"]);
    expect(data.days[0].label).toBe("1/29(목)");
    expect(dayLabel("2026-01-31")).toBe("1/31(토)");
    expect(hourLabels(23, 26)).toEqual(["23:00", "00:00", "01:00"]);
  });

  it("has no table before the schedule is published, even though the server sends the days", () => {
    const data = timetableFrom({ status: "NOT_PUBLISHED", publishedAt: null, days: [{ day: 1, date: "2026-01-29", dayLabel: "" }], items: [] });
    expect(data).toEqual({ days: [], items: [] });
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
    const guides = cutGuides(grid, card);
    expect(guides.lines.filter((l) => l.x1 === l.x2).map((l) => l.x1)).toEqual([15, 105, 195]);
  });

  it("draws cut lines inside the block of cards and crop marks in the margin, none where the cards reach the edge", () => {
    const card = { widthMm: 90, heightMm: 55 };
    const { lines, marks } = cutGuides(gridFor(card), card);
    // 3 vertical + 6 horizontal lines, each only across the cards (15–195 × 11–286).
    expect(lines).toHaveLength(9);
    expect(lines[0]).toEqual({ x1: 15, y1: 11, x2: 15, y2: 286 });
    expect(lines[3]).toEqual({ x1: 15, y1: 11, x2: 195, y2: 11 });
    // One mark above and below each vertical cut, one left and right of each horizontal cut, off the cards by 1.5 mm.
    expect(marks).toHaveLength(3 * 2 + 6 * 2);
    expect(marks[0]).toEqual({ x1: 15, y1: 3.5, x2: 15, y2: 9.5 });
    expect(marks.every((m) => m.x1 >= 0 && m.y1 >= 0 && m.x2 <= 210 && m.y2 <= 297)).toBe(true);
    for (const m of marks) expect(m.x1 < 15 || m.x1 > 195 || m.y2 < 11 || m.y1 > 286).toBe(true);

    const a6 = { widthMm: 105, heightMm: 148 };
    const full = cutGuides(gridFor(a6), a6);
    expect(full.marks).toEqual([]);
    expect(full.lines).toHaveLength(6);
  });
});

describe("template parse", () => {
  it("reads a timetable saved before its colours existed with the default colours", () => {
    const saved = {
      schema: 1,
      card: { widthMm: 105, heightMm: 148 },
      front: { background: "#ffffff", elements: [] },
      back: { background: "#ffffff", elements: [{ id: "t1", type: "timetable", x: 3, y: 3, w: 99, h: 142, size: 6, color: "#000000", startHour: 7, endHour: 26 }] },
    };
    const [tt] = parseTemplate(saved)!.back.elements;
    expect(tt).toMatchObject({ fill: "#f3f3f3", headFill: "#eeeeee", stroke: "#999999", headColor: "#000000" });
    const coloured = { ...saved, back: { ...saved.back, elements: [{ ...saved.back.elements[0], fill: "#fde2e4", headFill: "#1f2a5a", stroke: "#333333" }] } };
    expect(parseTemplate(coloured)!.back.elements[0]).toMatchObject({ fill: "#fde2e4", headFill: "#1f2a5a", stroke: "#333333" });
    expect(createElement("timetable", saved.card)).toMatchObject({ fill: "#f3f3f3", headFill: "#eeeeee", stroke: "#999999" });
  });
});

describe("비율 고정", () => {
  const card = { widthMm: 105, heightMm: 148 };
  it("is on for logos and images, off for backgrounds and rectangles, unless set", () => {
    expect(ratioLocked(createElement("image", card, { role: "logo" }))).toBe(true);
    expect(ratioLocked(createElement("image", card, { role: "image" }))).toBe(true);
    expect(ratioLocked(createElement("image", card, { role: "background" }))).toBe(false);
    expect(ratioLocked(createElement("rect", card))).toBe(false);
    expect(ratioLocked(createElement("rect", card, { lockRatio: true }))).toBe(true);
    expect(ratioLocked(createElement("image", card, { role: "logo", lockRatio: false }))).toBe(false);
    expect(ratioLocked(createElement("text", card))).toBe(false);
  });

  it("follows the axis that moved further, keeps the opposite corner, and stops at the card edge", () => {
    const box = { x: 10, y: 10, w: 40, h: 20 };
    expect(ratioResize(box, { left: false, top: false }, 20, 2, card, 2)).toEqual({ x: 10, y: 10, w: 60, h: 30 });
    const nw = ratioResize(box, { left: true, top: true }, -2, -4, card, 2); // height grew more: 20 → 24
    expect(nw).toEqual({ x: 2, y: 6, w: 48, h: 24 });
    // x would go below 0: the room on the left (50 mm) limits it instead.
    const limited = ratioResize(box, { left: true, top: false }, -100, 0, card, 2);
    expect(limited).toMatchObject({ x: 0, w: 50, h: 25 });
    expect(ratioResize(box, { left: false, top: false }, -100, -100, card, 2)).toMatchObject({ w: 4, h: 2 });
    expect(scaleTo(box, card, { w: 80 })).toMatchObject({ w: 80, h: 40 });
    expect(scaleTo(box, card, { w: 200 })).toMatchObject({ w: 95, h: 47.5 });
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

  it("carries the layout along in proportion when the card changes size (A6 → 명함)", () => {
    const t = emptyTemplate();
    const name = { ...createElement("text", t.card), x: 8.4, y: 59, w: 88.2, h: 30, size: 40 };
    const band = { ...createElement("rect", t.card), x: 0, y: 128, w: 105, h: 20 };
    const line = { ...createElement("line", t.card), x: 17.5, y: 100, w: 70, h: 1 };
    const logo = { ...createElement("image", t.card), x: 40, y: 10, w: 25, h: 25 };
    const big = { ...t, front: { ...t.front, elements: [name, band, line, logo] } };
    const [n, b, l, g] = resizeCard(big, 90, 55).front.elements;
    for (const e of [n, b, l, g]) {
      expect(e.x + e.w).toBeLessThanOrEqual(90);
      expect(e.y + e.h).toBeLessThanOrEqual(55);
    }
    // The band still runs along the bottom edge, the full width.
    expect(b).toMatchObject({ x: 0, w: 90, y: 47.57, h: 7.43 });
    // The text box keeps its place and its letters shrink with the card.
    expect(n).toMatchObject({ x: 7.2, y: 21.93, w: 75.6, h: 11.15 });
    expect(n.type === "text" && n.size).toBeCloseTo(40 * (55 / 148), 1);
    // The logo keeps its shape around the same centre.
    expect(g.w).toBe(g.h);
    expect(g.x + g.w / 2).toBeCloseTo((52.5 * 90) / 105, 1);
  });
});
