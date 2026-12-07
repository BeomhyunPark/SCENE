import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(process.cwd(), "src/components/participant");
const rule = (css: string, selector: string) => css.match(new RegExp(`${selector.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`))?.[1] ?? "";

describe("전체 방 배정표 링크로 내려가는 자리 (#717)", () => {
  it("내려가는 자리는 머리줄(56px) 높이 이상 띄운다", () => {
    const header = rule(readFileSync(join(dir, "ParticipantShell.css"), "utf8"), ".participant-shell__header");
    const rosterOffset = Number(rule(readFileSync(join(dir, "RoomsScreen.css"), "utf8"), ".participant-room__roster").match(/scroll-margin-top:\s*(\d+)px/)?.[1]);
    const headerHeight = Number(header.match(/height:\s*(\d+)px/)?.[1] ?? 56);
    expect(rosterOffset).toBeGreaterThanOrEqual(headerHeight);
  });
});
