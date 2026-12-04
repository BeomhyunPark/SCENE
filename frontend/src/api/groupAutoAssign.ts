import { apiRequest } from "./client";
import { ApiError } from "./errors";
import type { BoardParticipant, Group } from "./groups";

/**
 * 조 "자동 편성" (DEC-100, api.md "조 자동 편성"). Puts every unassigned participant into a group of
 * the working copy. `method` is `AI`, `RULE` (the server used its own distribution) or `NONE`
 * (nobody was unassigned). Nothing is published.
 */
export type AutoAssignResult = { placed: number; method: "AI" | "RULE" | "NONE"; boardVersion: number };

export function autoAssignGroups(eventId: string, expectedBoardVersion: number): Promise<AutoAssignResult> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/groups/auto-assign`, {
    method: "POST",
    body: { expectedBoardVersion },
  }).then((value) => {
    const result = value as Partial<AutoAssignResult> | null;
    if (
      typeof result !== "object" ||
      result === null ||
      typeof result.placed !== "number" ||
      (result.method !== "AI" && result.method !== "RULE" && result.method !== "NONE") ||
      typeof result.boardVersion !== "number"
    ) {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    return { placed: result.placed, method: result.method, boardVersion: result.boardVersion };
  });
}

/** The one line after a run. */
export function autoAssignMessage(result: AutoAssignResult): string {
  if (result.placed === 0) return "미배정 참가자가 없어요.";
  const count = result.placed.toLocaleString("ko-KR");
  return result.method === "RULE"
    ? `${count}명을 기본 규칙으로 나눴어요. 고친 뒤 공개해 주세요.`
    : `${count}명을 조에 나눴어요. 고친 뒤 공개해 주세요.`;
}

/** Whether every group has its leader (DEC-100 §3): auto assignment needs one in each group. */
export function leadersReady(groups: Group[], people: BoardParticipant[]): boolean {
  if (groups.length === 0) return false;
  const led = new Set(people.filter((person) => person.leader && person.groupId !== null).map((person) => person.groupId));
  return groups.every((group) => led.has(group.groupId));
}
