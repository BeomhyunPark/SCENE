import { describe, expect, it } from "vitest";
import { parseTemplate } from "../nameTag/template";
import { hallOf, nameTagOf, untouched } from "./pieceTemplates";

const palette = { paper: "#f2efe3", ink: "#0c2a30", color: "#0f4f57", onArt: "#f4f2e6" };
const ART = "data:image/jpeg;base64,/9j/";

describe("명찰과 큰 화면이 되는 모양", () => {
  it("편집기가 읽는 템플릿이고, 사람마다 달라지는 글은 요소로 남는다", () => {
    const tag = parseTemplate(nameTagOf(ART, palette))!;
    expect(tag.front.elements.map((element) => (element.type === "text" ? element.text : element.type))).toEqual(["image", "{조 역할}", "{이름}", "{행사 이름}"]);
    expect(tag.back.elements[0]).toMatchObject({ type: "timetable", headFill: "#0f4f57", headColor: "#ffffff" });
    const hall = parseTemplate(hallOf(ART, "#0f4f57", "#f4f2e6"))!;
    expect(hall.front.elements).toHaveLength(4);
  });

  it("넣은 그대로면 알아보고, 하나라도 손보면 운영자의 것으로 본다", () => {
    const make = (art: string) => nameTagOf(art, { paper: "#ffffff", ink: "#111111", color: "#111111", onArt: "#ffffff" });
    const tag = nameTagOf(ART, palette);
    expect(untouched(tag, make)).toBe(true);
    const moved = { ...tag, front: { ...tag.front, elements: tag.front.elements.map((element) => (element.id === "design-name" ? { ...element, y: element.y + 5 } : element)) } };
    expect(untouched(moved, make)).toBe(false);
    // 행사 이름이 한 줄이던 때에 넣은 명찰도 그대로 넣은 것이다.
    const old = { ...tag, front: { ...tag.front, elements: tag.front.elements.map((element) => (element.id === "design-event" ? { ...element, y: 132, h: 7 } : element)) } };
    expect(old).not.toEqual(tag);
    expect(untouched(old, make)).toBe(true);
    expect(untouched(hallOf(ART, "#fff", "#000"), make)).toBe(false);
  });
});
