import { describe, expect, it } from "vitest";
import { MAX_HEIGHT, MAX_WIDTH, MIN_WIDTH } from "./model";
import { fitHeight, fitWidth } from "./fitSize";

const measure = (text: string) => text.length * 10;

describe("fitWidth", () => {
  it("fits the longest cell line, counting each line of a multi-line cell on its own", () => {
    expect(fitWidth(["가나", "가나다라마바\n가"], "", measure)).toBe(60 + 16);
  });
  it("fits the header when it is longer than every cell", () => {
    expect(fitWidth(["가"], "아주긴머리글입니다", measure)).toBe(90 + 64);
  });
  it("stays within the allowed widths", () => {
    expect(fitWidth([], "", measure)).toBe(MIN_WIDTH);
    expect(fitWidth(["가".repeat(500)], "", measure)).toBe(MAX_WIDTH);
  });
});

describe("fitHeight", () => {
  it("is one line tall when nothing wraps", () => {
    expect(fitHeight([{ text: "짧은 글", width: 200 }], measure)).toBe(32);
  });
  it("counts newlines and wrapped lines, taking the tallest cell of the row", () => {
    const cells = [
      { text: "a\nb\nc", width: 200 },
      { text: "x".repeat(40), width: 116 },
    ];
    // 40 chars * 10px = 400px over 100px of room -> 4 lines; the other cell has 3.
    expect(fitHeight(cells, measure)).toBe(4 * 20 + 12);
  });
  it("stays within the allowed heights", () => {
    expect(fitHeight([{ text: "x".repeat(5000), width: 80 }], measure)).toBe(MAX_HEIGHT);
  });
});
