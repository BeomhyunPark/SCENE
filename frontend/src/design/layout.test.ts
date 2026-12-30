import { describe, expect, it } from "vitest";
import type { Slot } from "../api/eventDesignAi";
import { layOut, overlap, type Ground, type Measure } from "./layout";

const FACTS = { event: "2027 성탄 발표회", dates: "12.24", days: "금", place: "본당", church: "한빛교회" };
const PALETTE = { paper: "#ffffff", ink: "#111111", color: "#0f4f57", onArt: "#f4f2e6" };
/** 한 글자가 크기의 0.9배. */
const measure: Measure = (text) => [...text].length * 90;
const dark: Ground = () => ({ dark: 0.01, light: 0.03 });
const slot = (name: Slot["slot"], more: Partial<Slot>): Slot => ({ slot: name, text: "", x: 80, y: 300, size: 60, font: "gothic", weight: 700, color: "#ffffff", align: "left", tracking: 0, rotate: 0, vertical: false, ...more });
const poster = (title: Partial<Slot> = {}): Slot[] => [
  slot("title", { text: "첫 소리", size: 200, ...title }),
  slot("dates", { y: 700, size: 90 }),
  slot("event", { y: 900, size: 40 }),
  slot("place", { y: 1000, size: 40 }),
];
const lay = (slots: Slot[], ground = dark) => layOut("poster", slots, FACTS, "", PALETTE, measure, ground);
const find = (laid: ReturnType<typeof lay>, name: string) => laid.placed.find((one) => one.slot === name)!;

describe("글자 자리 맞추기", () => {
  it("좋은 자리는 그대로 두고 앱에 있는 글을 넣는다", () => {
    const laid = lay(poster());
    expect(laid.notes).toEqual([]);
    expect(laid.placed.map((one) => one.text)).toEqual(["첫 소리", "12.24", "2027 성탄 발표회", "본당"]);
    expect(find(laid, "title")).toMatchObject({ x: 80, y: 300, size: 200, color: "#ffffff" });
  });

  it("긴 제목은 줄이고, 화면을 벗어나면 안으로 옮긴다", () => {
    const long = find(lay(poster({ text: "모든 것을 새롭게 하시네" })), "title");
    expect(long.box.x0).toBeGreaterThanOrEqual(43.9);
    expect(long.box.x1).toBeLessThanOrEqual(956.1);
    expect(lay(poster({ text: "모든 것을 새롭게 하시네" })).notes[0]).toMatch(/title "모든 것을 새롭게 하시네"이 자리를 넘어서/);
    expect(find(lay(poster({ y: 20 })), "title").box.y0).toBeGreaterThanOrEqual(43.9);
  });

  it("배경과 비슷한 글자색은 이 디자인의 읽히는 색으로 바꾸고, 그래도 안 읽히면 알린다", () => {
    expect(find(lay(poster({ color: "#101010" })), "title").color).toBe("#ffffff");
    const mixed: Ground = () => ({ dark: 0.02, light: 0.9 });
    const laid = lay(poster(), mixed);
    expect(laid.placed.every((one) => one.calm)).toBe(true);
    expect(laid.notes.some((note) => note.includes("묻혀"))).toBe(true);
  });

  it("겹치거나 빠진 글을 알린다", () => {
    const slots = poster().filter((one) => one.slot !== "place");
    slots[1] = slot("dates", { y: 300, size: 90 });
    const { notes } = lay(slots);
    expect(notes.some((note) => note.includes("겹친다"))).toBe(true);
    expect(notes).toContain("place이 빠졌다.");
    expect(layOut("poster", slots, { ...FACTS, place: "" }, "", PALETTE, measure, dark).notes).not.toContain("place이 빠졌다.");
  });

  it("세로로 쌓은 글자는 아래로 자란다", () => {
    const title = find(lay(poster({ vertical: true, x: 500, y: 100, size: 150 })), "title");
    expect(title.box.x1 - title.box.x0).toBeCloseTo(150);
    expect(title.box.y1).toBeGreaterThan(550);
    expect(overlap({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 5, y0: 0, x1: 25, y1: 10 })).toBeCloseTo(0.5);
  });
});
