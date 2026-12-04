import { describe, expect, it } from "vitest";
import { autoAssignMessage, leadersReady } from "./groupAutoAssign";
import type { BoardParticipant, Group } from "./groups";

const group = (groupId: string): Group => ({ groupId, name: groupId, sortOrder: 0, version: 1 });
const person = (groupId: string | null, leader: boolean) => ({ groupId, leader }) as BoardParticipant;

describe("자동 편성 (DEC-100)", () => {
  it("needs a leader in every group", () => {
    expect(leadersReady([], [])).toBe(false);
    expect(leadersReady([group("a"), group("b")], [person("a", true), person("b", false)])).toBe(false);
    expect(leadersReady([group("a"), group("b")], [person("a", true), person("b", true), person(null, false)])).toBe(true);
  });

  it("says in one line how people were placed", () => {
    expect(autoAssignMessage({ placed: 186, method: "AI", boardVersion: 2 })).toBe("186명을 조에 나눴어요. 고친 뒤 공개해 주세요.");
    expect(autoAssignMessage({ placed: 3, method: "RULE", boardVersion: 2 })).toBe("3명을 기본 규칙으로 나눴어요. 고친 뒤 공개해 주세요.");
    expect(autoAssignMessage({ placed: 0, method: "NONE", boardVersion: 2 })).toBe("미배정 참가자가 없어요.");
  });
});
