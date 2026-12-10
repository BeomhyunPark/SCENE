import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/components/EventField.css"), "utf8");

/** The body of the first rule for `selector` inside the phone media block (#706). */
function phoneRule(selector: string): string {
  const block = css.match(/@media \(max-width: 600px\) \{([\s\S]*?)\n\}\n/);
  expect(block, "phone media block").not.toBeNull();
  const rule = block![1].match(new RegExp(`${selector.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`));
  expect(rule, selector).not.toBeNull();
  return rule![1];
}

describe("현장 운영 칩의 누르는 자리 (#706)", () => {
  it("휴대폰에서 거르기 칩은 보이는 높이가 작은 컨트롤 높이(#913)이고, 누르는 자리는 위아래 4px씩 넓으며 칩 사이가 8px이다", () => {
    expect(phoneRule(".event-field__filter")).toMatch(/min-height:\s*var\(--scene-control-height-s\)/);
    expect(phoneRule(".event-field__filter::after")).toMatch(/inset:\s*-4px -3px/);
    expect(phoneRule(".event-field__filters")).toMatch(/gap:\s*8px/);
  });

  it("휴대폰에서 'HH:MM 기준' 글자 버튼은 줄 높이 16px에 위아래 12px로 40px이다", () => {
    expect(phoneRule(".event-field__read")).toMatch(/padding:\s*12px 10px/);
    expect(css).toMatch(/\.event-field__read \{[^}]*font:[^;]*\/16px/);
  });

  it("보이지 않는 누르는 영역이 옆 줄 칩과 겹치지 않는다: 위아래 4px씩만 넓혀 줄 사이 8px 안에 머문다", () => {
    expect(phoneRule(".event-field__filters")).toMatch(/gap:\s*8px/);
    expect(phoneRule(".event-field__read::after")).toMatch(/inset:\s*0 -4px/);
  });
});
