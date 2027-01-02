import { describe, expect, it } from "vitest";
import { luminance, rgb, signColors } from "./color";

const flat = (color: string) => ({ dark: luminance(rgb(color)), light: luminance(rgb(color)) });
const yellow = { paper: "#ffe566", ink: "#5a2c0c", color: "#1c51ad", onArt: "#1c51ad" };
const lake = { paper: "#f2efe3", ink: "#0c2a30", color: "#0f4f57", onArt: "#f4f2e6" };

describe("안내 표지의 글자색", () => {
  it("밝은 바탕에서는 대표색과 먹색, 어두운 바탕에서는 그림 위의 글자색을 쓴다", () => {
    expect(signColors(yellow, flat("#fde047"))).toEqual({ name: "#1c51ad", text: "#5a2c0c", panel: null });
    expect(signColors(lake, flat("#03495a"))).toEqual({ name: "#f4f2e6", text: "#f4f2e6", panel: null });
  });

  it("가운데가 밝고 어두운 것이 섞여 어떤 색도 안 읽히면 종이를 댄다", () => {
    expect(signColors(lake, { dark: 0.02, light: 0.8 })).toEqual({ name: "#0f4f57", text: "#0c2a30", panel: "#f2efe3" });
  });
});
