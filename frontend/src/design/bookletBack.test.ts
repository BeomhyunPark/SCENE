import { describe, expect, it } from "vitest";
import { meet, toneGap } from "./bookletBack";

const [W, H] = [32, 45];
/** 견주어 보는 크기의 그림. */
const picture = (color: (x: number, y: number) => [number, number, number]) => Uint8ClampedArray.from({ length: W * H * 4 }, (_, at) => {
  const [x, y] = [Math.floor(at / 4) % W, Math.floor(at / 4 / W)];
  return at % 4 === 3 ? 255 : color(x, y)[at % 4];
});

describe("책자 뒤표지", () => {
  it("다시 그린 앞표지가 조금 다르면 접히는 선에서만 색을 맞춘다", () => {
    const gap = toneGap(picture(() => [100, 90, 80]), picture((x) => (x < 4 ? [90, 90, 100] : [100, 90, 80])))!;
    expect(gap).toHaveLength(H);
    expect(gap[0]).toEqual([10, 0, -20]);
    const back = { data: new Uint8ClampedArray(10 * 3 * 4).fill(120), width: 10, height: 3 };
    meet(back, gap);
    const at = (x: number) => [...back.data.slice((10 + x) * 4, (10 + x) * 4 + 4)];
    expect(at(9)).toEqual([130, 120, 100, 120]);
    expect(at(0)).toEqual([120, 120, 120, 120]);
  });

  it("앞표지를 그대로 두지 않은 그림은 쓰지 않는다", () => {
    expect(toneGap(picture((x) => [x * 8, 0, 0]), picture((x) => [255 - x * 8, 0, 0]))).toBeNull();
    expect(toneGap(picture(() => [20, 40, 60]), picture(() => [200, 180, 160]))).toBeNull();
  });
});
