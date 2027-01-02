import { describe, expect, it } from "vitest";
import type { DesignFacts, Slot, SlotName } from "../api/eventDesignAi";
import { layOut, SHAPES, type Measure } from "./layout";
import { added, boxesOf, moved, reachOf, resized, restyle, scale, shift, slack } from "./letterEdit";

const facts: DesignFacts = { event: "여름 행사", dates: "7.28 – 30", days: "수 – 금", place: "본당", church: "한빛교회" };
const palette = { paper: "#ffffff", ink: "#111111", color: "#1f2a5a", onArt: "#ffffff" };
const measure: Measure = (text, font) => [...text].length * (font === "brush" ? 60 : 90);
const slot = (name: SlotName, text: string, x: number, y: number, size: number): Slot => ({ slot: name, text, x, y, size, font: "gothic", weight: 700, color: "#ffffff", align: "left", tracking: 0, rotate: 0, vertical: false });
const poster = [slot("title", "첫 줄", 100, 300, 160), slot("title", "둘째 줄", 140, 470, 160), slot("dates", "", 100, 700, 60)];
const placedOf = (slots: Slot[], own = true) => layOut("poster", slots, facts, "", palette, measure, () => ({ dark: 0, light: 0.02 }), own).placed;

describe("글자를 직접 옮기기 (DEC-190)", () => {
  it("제목은 여러 줄이 한 덩이로 움직이고, 가장자리에서 함께 멈춘다", () => {
    const title = boxesOf(placedOf(poster)).get("title")!;
    const to = moved("poster", title, [], -900, 0, 0);
    const [a, b, dates] = shift(poster, "title", to.dx, to.dy);
    expect(b.x - a.x).toBe(40);
    expect(boxesOf(placedOf([a, b, dates])).get("title")!.x0).toBeCloseTo(SHAPES.poster.edge[0]);
    expect(dates).toEqual(poster[2]);
  });

  it("가운데에 가까우면 붙고, 멀면 그대로 둔다", () => {
    const box = boxesOf(placedOf(poster)).get("dates")!;
    const toMiddle = 500 - (box.x0 + box.x1) / 2;
    const near = moved("poster", box, [], toMiddle + 6, 0, 10);
    expect(near.dx).toBeCloseTo(toMiddle);
    expect(near.guides.x).toEqual([500]);
    expect(moved("poster", box, [], toMiddle + 40, 0, 10).guides.x).toEqual([]);
  });

  it("모서리를 끌면 반대쪽 모서리는 그대로이고, 자리 밖과 읽을 수 없는 크기에서 멈춘다", () => {
    const box = boxesOf(placedOf(poster)).get("title")!;
    const anchor = { x: box.x0, y: box.y0 };
    const { min, max } = reachOf("poster", poster, "title", box, anchor);
    const grown = boxesOf(placedOf(scale(poster, "title", anchor, max))).get("title")!;
    expect(grown.x0).toBeCloseTo(box.x0);
    expect(grown.y0).toBeCloseTo(box.y0);
    expect(Math.max(grown.x1 - (1000 - 44), grown.y1 - (1414 - 44))).toBeCloseTo(0);
    expect(160 * min).toBeCloseTo(SHAPES.poster.least * 2);
  });

  it("크기 막대로 가장 크게 키워도 자리 안에 든다", () => {
    const box = boxesOf(placedOf(poster)).get("title")!;
    const { max } = reachOf("poster", poster, "title", box, { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 });
    const grown = boxesOf(placedOf(resized("poster", poster, "title", box, max))).get("title")!;
    expect(grown.x0).toBeGreaterThanOrEqual(43.9);
    expect(grown.x1).toBeLessThanOrEqual(956.1);
  });

  it("글꼴과 색은 같은 글이 놓인 모든 곳에서 바뀌고, 자리는 그대로다", () => {
    const next = restyle({ poster, banner: [slot("title", "첫 줄 둘째 줄", 200, 600, 300), slot("dates", "", 900, 600, 200)] }, "title", { font: "brush", color: "#ff8800" }, facts, "", measure);
    expect(next.poster.map((one) => one.font)).toEqual(["brush", "brush", "gothic"]);
    expect(next.banner!.map((one) => one.color)).toEqual(["#ff8800", "#ffffff"]);
    expect(next.poster[0]).toMatchObject({ x: 100, y: 300, size: 240 });
    expect(next.card).toBeUndefined();
  });

  it("직접 고른 색은 잘 안 읽혀도 바꾸지 않는다", () => {
    const dim = [{ ...poster[0], color: "#101010" }];
    expect(placedOf(dim)[0]).toMatchObject({ color: "#101010", calm: true });
    expect(placedOf(dim, false)[0].color).toBe("#ffffff");
  });

  it("처음부터 없던 글을 넣으면 다른 글과 겹치지 않는다", () => {
    const placed = placedOf(poster);
    const next = placedOf(added("poster", poster, "church", facts.church, placed, measure));
    const church = boxesOf(next).get("church")!;
    for (const one of placed) expect(one.box.x0 < church.x1 && one.box.x1 > church.x0 && one.box.y0 < church.y1 && one.box.y1 > church.y0).toBe(false);
  });

  it("작은 글은 넓게 잡되 이웃한 글과는 사이를 반씩 나눈다", () => {
    const box = { x0: 100, y0: 200, x1: 300, y1: 220 };
    const sides = slack(box, [{ x0: 100, y0: 230, x1: 400, y1: 260 }, { x0: 360, y0: 190, x1: 500, y1: 225 }]);
    expect(sides).toEqual({ top: Infinity, right: 30, bottom: 5, left: Infinity });
  });
});
