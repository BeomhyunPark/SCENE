import { describe, expect, it } from "vitest";

// Menu icons are <img>, so CSS cannot recolour them for the current page: the label and the bar above it
// mark it. An icon drawn in the brand colour looks current on every screen (#873: 홈 on 일정표·식수·업무·공지).
const icons = import.meta.glob("../assets/event-nav/*.svg", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

describe("operator menu icons", () => {
  it("are not drawn in the brand colour that marks the current page", () => {
    const brand = Object.entries(icons)
      .filter(([, svg]) => /(?:stroke|fill)="#0B5866"/i.test(svg))
      .map(([path]) => path);
    expect(Object.keys(icons).length).toBeGreaterThan(5);
    expect(brand).toEqual([]);
  });
});
