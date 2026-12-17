import { describe, expect, it } from "vitest";
import { autoAssignMessage, leadersReady } from "./groupAutoAssign";
import type { BoardParticipant, Group } from "./groups";

const group = (groupId: string): Group => ({ groupId, name: groupId, sortOrder: 0, version: 1 });
const person = (groupId: string | null, leader: boolean) => ({ groupId, leader }) as BoardParticipant;

describe("자동 편성 (DEC-103)", () => {
  it("needs a leader in every group", () => {
    expect(leadersReady([], [])).toBe(false);
    expect(leadersReady([group("a"), group("b")], [person("a", true), person("b", false)])).toBe(false);
    expect(leadersReady([group("a"), group("b")], [person("a", true), person("b", true), person(null, false)])).toBe(true);
  });

  it("says in one line how people were placed", () => {
    expect(autoAssignMessage({ placed: 186, method: "AI", boardVersion: 2 })).toBe("186명을 조에 나눴어요. 확인한 뒤 공개해 주세요.");
    expect(autoAssignMessage({ placed: 3, method: "RULE", boardVersion: 2 })).toBe("3명을 기본 규칙으로 나눴어요. 확인한 뒤 공개해 주세요.");
    expect(autoAssignMessage({ placed: 0, method: "NONE", boardVersion: 2 })).toBe("미배정 참가자가 없어요.");
  });

  it("says how many the options left unassigned, first among the extra sentences (DEC-126)", () => {
    expect(autoAssignMessage({ placed: 9, method: "AI", boardVersion: 2, conditionLeft: 0 })).toBe("9명을 조에 나눴어요. 확인한 뒤 공개해 주세요.");
    expect(autoAssignMessage({ placed: 9, method: "RULE", boardVersion: 2, conditionLeft: 3, apartLeft: 1 })).toBe(
      "9명을 기본 규칙으로 나눴어요. 확인한 뒤 공개해 주세요. 조건에 맞는 조가 없어 3명은 미배정으로 남겼어요. 조장·부조장과 짝이라 1명은 미배정으로 남겼어요.",
    );
    expect(autoAssignMessage({ placed: 0, method: "RULE", boardVersion: 2, conditionLeft: 4 })).toBe(
      "조에 넣은 사람이 없어요. 조건에 맞는 조가 없어 4명은 미배정으로 남겼어요.",
    );
  });

  it("adds the pairs left together only when the server sent the count (DEC-125)", () => {
    expect(autoAssignMessage({ placed: 9, method: "AI", boardVersion: 2, apartTogether: 0 })).toBe("9명을 조에 나눴어요. 확인한 뒤 공개해 주세요.");
    expect(autoAssignMessage({ placed: 9, method: "AI", boardVersion: 2, apartTogether: 2 })).toBe(
      "9명을 조에 나눴어요. 확인한 뒤 공개해 주세요. 같은 조를 피하지 못한 짝이 2쌍 있어요.",
    );
  });
});
