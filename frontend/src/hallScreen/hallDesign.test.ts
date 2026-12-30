import { describe, expect, it } from "vitest";
import { fill, type Side, type TextElement } from "../nameTag/template";
import { countText, hallSide, hallTemplate, hallValues, splitBackground } from "./hallDesign";

const screen = { title: "저녁 집회", start: "19:30", end: "21:30", eventName: "여름 수련회", spaceName: "새봄교회" };

function texts(side: Side, leftMs: number): string[] {
  return side.elements.filter((e): e is TextElement => e.type === "text").map((e) => fill(e.text, hallValues(screen, leftMs)));
}

describe("집회장 큰 화면 design (DEC-186)", () => {
  it("says the time left in the shortest way that reads", () => {
    expect(countText(12 * 60_000 + 34_000)).toBe("12:34");
    expect(countText(59_001)).toBe("1:00");
    expect(countText(3_754_000)).toBe("1:02:34");
    expect(countText(2.2 * 86_400_000)).toBe("3일");
    expect(countText(0)).toBe("0:00");
  });

  it("shows the name, the time left and the start, then the name and the hours", () => {
    const side = hallTemplate().front;
    expect(texts(hallSide(side, screen, false), 754_000)).toEqual(["저녁 집회", "12:34", "19:30 시작"]);
    expect(texts(hallSide(side, screen, true), 0)).toEqual(["저녁 집회", "19:30–21:30"]);
    expect(texts(hallSide(side, { ...screen, end: null }, true), 0)).toEqual(["저녁 집회", "19:30"]);
  });

  it("keeps the start on a design without the time left", () => {
    const side = hallTemplate().front;
    const plain = { ...side, elements: side.elements.filter((e) => e.id !== "left") };
    expect(texts(hallSide(plain, screen, true), 0)).toEqual(["저녁 집회", "19:30 시작"]);
  });

  it("makes a long name smaller until it fits its box", () => {
    const side = hallTemplate().front;
    const size = (title: string) => (hallSide(side, { ...screen, title }, false).elements.find((e) => e.id === "title") as TextElement).size;
    expect(size("저녁 집회")).toBe(23);
    expect(size("온 가족이 함께 드리는 여름 수련회 마지막 날 저녁 찬양과 기도의 밤")).toBeLessThan(18);
  });

  it("takes only a picture that covers the card to the edges of the screen", () => {
    const { front } = hallTemplate();
    expect(splitBackground(front).picture?.id).toBe("background");
    expect(splitBackground(front).side.elements.map((e) => e.id)).toEqual(["title", "left", "start"]);
    const small = { ...front, elements: front.elements.map((e) => (e.id === "background" ? { ...e, w: 60 } : e)) };
    expect(splitBackground(small)).toEqual({ picture: null, side: small });
  });
});
