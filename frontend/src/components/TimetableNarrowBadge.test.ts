import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const timetable = readFileSync(join(process.cwd(), "src/components/Timetable.css"), "utf8");
const participant = readFileSync(join(process.cwd(), "src/components/participant/ParticipantSchedule.css"), "utf8");

/** The declarations of every container query whose condition contains `condition`. */
function queries(condition: string): string {
  return [...timetable.matchAll(/@container block \(([^{]*)\) \{([\s\S]*?)\n\}\n/g)]
    .filter((match) => match[1].includes(condition))
    .map((match) => match[2])
    .join("\n");
}

describe("짧은 블록이 좁아져도 지금·다음 표시가 남는다 (#702)", () => {
  it("좁은 한 줄 블록은 지금·다음 표시를 숨기지 않고, 끝 시각만 먼저 숨긴다", () => {
    const narrowOneLine = queries("width < 200px) and (height < 47px");
    expect(narrowOneLine).toMatch(/timetable__time-end/);
    expect(narrowOneLine).not.toMatch(/timetable__badge/);
  });

  it("가장 좁은 한 줄 블록은 시계를 숨기되 표시가 든 시각 줄은 남긴다", () => {
    const narrowest = queries("width < 120px");
    expect(narrowest).toMatch(/timetable__clock/);
    expect(narrowest).toMatch(/:not\(:has\(\.timetable__badge\)\)/);
  });

  it("참가자 블록의 제목 줄은 줄바꿈하지 않아 표시가 잘려 나가지 않는다", () => {
    const rule = participant.match(/\.timetable__block \.participant-schedule__title \{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule![1]).toMatch(/flex-wrap:\s*nowrap/);
    expect(participant).toMatch(/\.participant-schedule__title > \.participant-schedule__badge \{[^}]*flex-shrink:\s*0/);
  });
});
