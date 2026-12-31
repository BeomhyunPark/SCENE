import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inkOf, toCmyk } from "./cmyk";
import { cmykJpeg } from "./jpeg";
import { within } from "./outline";
import { pdfOf } from "./pdf";
import { PAPER, tooLong } from "./sizes";

const table = new Uint8Array(readFileSync("src/design/print/cmyk.bin"));
const text = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(blob, "latin1");
  });
const joined = (parts: Uint8Array[]) => Buffer.concat(parts);

describe("인쇄 색", () => {
  it("흰색은 잉크가 없고, 어떤 색도 잉크 합이 250%를 넘지 않는다", () => {
    expect(inkOf(table, [255, 255, 255])).toEqual([0, 0, 0, 0]);
    let most = 0;
    for (let i = 0; i < table.length; i += 4) most = Math.max(most, table[i] + table[i + 1] + table[i + 2] + table[i + 3]);
    expect(most / 255).toBeLessThanOrEqual(2.51);
  });

  it("같은 색이 이어져도 하나씩 셈한 것과 같다", () => {
    const rgba = new Uint8Array([10, 90, 200, 255, 10, 90, 200, 255, 250, 20, 30, 255]);
    const out = new Uint8Array(12);
    toCmyk(table, rgba, out);
    expect([...out.subarray(0, 4)]).toEqual([...out.subarray(4, 8)]);
    expect([...out.subarray(8)].map((value) => value / 255)).toEqual(inkOf(table, [250, 20, 30]));
  });
});

describe("CMYK JPEG", () => {
  it("네 색, 준 크기로, 여덟의 배수가 아닌 크기도 끝까지 쓴다", () => {
    const writer = cmykJpeg(20, 13, 90);
    writer.rows(new Uint8Array(20 * 8 * 4).fill(90), 8);
    writer.rows(Uint8Array.from({ length: 20 * 5 * 4 }, (_, i) => (i * 37) & 255), 5);
    const file = joined(writer.end());
    expect(file.readUInt16BE(0)).toBe(0xffd8);
    expect(file.readUInt16BE(file.length - 2)).toBe(0xffd9);
    const frame = file.indexOf(Buffer.from([0xff, 0xc0]));
    expect([file.readUInt16BE(frame + 5), file.readUInt16BE(frame + 7), file[frame + 9]]).toEqual([13, 20, 4]);
  });
});

describe("PDF", () => {
  const curves = [{ op: "M" as const, at: [0, 0] }, { op: "L" as const, at: [1000, 1000] }, { op: "Z" as const, at: [] }];
  const file = (bleed: number, scale: number) =>
    text(pdfOf({ width: 5000, height: 900, bleed, scale }, { jpeg: [new Uint8Array(3)], width: 1, height: 1 }, [{ curves, color: [0, 0, 0, 1] }], (x, y) => [x, y]));

  it("실제 크기와 10분의 1", async () => {
    expect(await file(0, 1)).toContain("/MediaBox [0 0 14173.228 2551.181]");
    expect(await file(0, 0.1)).toContain("/MediaBox [0 0 1417.323 255.118]");
  });

  it("여백은 바깥에 두고 재단선은 TrimBox로, 글자는 왼쪽 위에서 잰다", async () => {
    const made = await file(10, 0.1);
    expect(made).toContain("/TrimBox [2.835 2.835 1420.157 257.953]");
    expect(made).toContain("2.835 257.953 m");
  });

  it("508cm보다 긴 것은 실제 크기로 낼 수 없다", () => {
    expect(PAPER.banner.sizes.map(tooLong)).toEqual([false, true]);
  });
});

it("unicode-range의 묶음과 낱자를 가린다", () => {
  const has = within("U+ac00-ac1f, U+20, U+4??");
  expect([0xac10, 0x20, 0x4ab].map(has)).toEqual([true, true, true]);
  expect([0xac20, 0x21, 0x500].map(has)).toEqual([false, false, false]);
});
