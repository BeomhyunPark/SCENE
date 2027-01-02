import { describe, expect, it } from "vitest";
import type { DesignDraft } from "../api/eventDesignAi";
import { bannerPart, paintBanner, type Pictures } from "./compose";
import type { Placed } from "./layout";
import { spread } from "./print/printSheet";

const sized = (width: number, height: number) => Object.assign(document.createElement("canvas"), { width, height });
const draft = { wideLetters: { bannerY: 0.25, bannerColor: "#112233" } } as unknown as DesignDraft;
const pictures = (banner: Pictures["banner"]): Pictures => ({ portrait: sized(1088, 1536), landscape: sized(1824, 1024), banner, sign: null, cover: null });

/** 그림이 놓인 자리만 적어 두는 가짜 캔버스. */
function placed(given: Pictures, w: number, h: number, grow = 1) {
  const drawn: { picture: unknown; at: number[] }[] = [];
  const nothing = () => undefined;
  const context = {
    save: nothing, restore: nothing, beginPath: nothing, rect: nothing, clip: nothing, fillRect: nothing,
    createLinearGradient: () => ({ addColorStop: nothing }),
    drawImage: (picture: unknown, ...at: number[]) => drawn.push({ picture, at }),
  } as unknown as CanvasRenderingContext2D;
  paintBanner(context, { draft, pictures: given }, w, h, grow);
  expect(drawn).toHaveLength(1);
  const [x, y, width, height] = drawn[0].at;
  return { picture: drawn[0].picture, x, y, width, height };
}

describe("현수막 그림", () => {
  it("현수막 그림이 있으면 왼쪽 끝부터 오른쪽 끝까지 채우고, 고른 높이를 보인다", () => {
    const long = pictures(sized(3072, 1024));
    for (const [w, h, grow] of [[5556, 1000, 1], [6667, 1000, 1.2]]) {
      const at = placed(long, w, h, grow);
      expect(at.picture).toBe(long.banner);
      expect(at.x).toBeCloseTo(0);
      expect(at.width).toBeCloseTo(w);
      expect(at.y).toBeCloseTo((h - w / 3) * 0.25);
      expect(at.y + at.height).toBeGreaterThanOrEqual(h);
    }
    const [top, bottom] = bannerPart({ draft, pictures: long });
    expect(bottom - top).toBeCloseTo(1000 / 1852, 3);
    expect(top).toBeCloseTo((1 - 1000 / 1852) * 0.25, 3);
  });

  it("전에 만든 시안은 가로 그림을 오른쪽 끝에 두던 그대로다", () => {
    const old = pictures(null);
    const at = placed(old, 5556, 1000);
    expect(at.picture).toBe(old.landscape);
    expect(at.x + at.width).toBeCloseTo(5556);
    expect(at.height).toBeCloseTo(1450);
    const [top, bottom] = bannerPart({ draft, pictures: old });
    expect(bottom - top).toBeCloseTo(1 / 1.45);
  });

  it("더 긴 현수막에서는 덩이마다 그림을 따라 옮기고, 붙어 있는 글은 함께 움직인다", () => {
    const at = (slot: string, x0: number, x1: number) => ({ slot, x: x0, box: { x0, x1, y0: 0, y1: 100 } }) as unknown as Placed;
    const [title, dates, days] = spread([at("title", 300, 1900), at("dates", 3700, 4300), at("days", 4380, 4700)], 1.2);
    expect(title.x).toBeCloseTo(300 + 1100 * 0.2);
    expect(dates.x).toBeCloseTo(3700 + 4200 * 0.2);
    expect(days.box.x0 - dates.box.x1).toBeCloseTo(80);
  });
});
