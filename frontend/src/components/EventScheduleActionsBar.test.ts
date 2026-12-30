import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/components/EventSchedule.css"), "utf8");

/** The body of the first top-level rule for `selector`. */
function rule(selector: string): string {
  const match = css.match(new RegExp(`\\n${selector.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`));
  expect(match, selector).not.toBeNull();
  return match![1];
}

describe("일정 추가·수정하기의 저장 버튼 줄 (#766)", () => {
  it("휴대폰 하단 메뉴 막대가 차지하는 만큼 띄워 막대 뒤에 가려지지 않는다", () => {
    expect(rule(".event-schedule__actions")).toMatch(/bottom:\s*var\(--operator-bottom-nav-space,\s*0px\)/);
  });

  it("하단 막대 높이에 이미 들어 있는 안전 영역을 버튼 줄 안쪽 여백에 다시 더하지 않는다", () => {
    expect(rule(".event-schedule__actions")).not.toMatch(/safe-area-inset-bottom/);
  });
});
