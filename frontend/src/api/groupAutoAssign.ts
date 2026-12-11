import { apiRequest } from "./client";
import { ApiError } from "./errors";
import type { BoardParticipant, Group } from "./groups";

/**
 * 조 "자동 편성" (DEC-103, api.md "조 자동 편성"). Puts every unassigned participant into a group of
 * the working copy. `method` is `AI`, `RULE` (the server used its own distribution) or `NONE`
 * (nobody was unassigned). Nothing is published.
 */
export type AutoAssignResult = {
  placed: number;
  method: "AI" | "RULE" | "NONE";
  boardVersion: number;
  /** Pairs kept apart (DEC-123) this run left in one group. Only an operator with GROUP_SEPARATION_MANAGE gets it. */
  apartTogether?: number;
};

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
    const out: AutoAssignResult = { placed: result.placed, method: result.method, boardVersion: result.boardVersion };
    if (typeof result.apartTogether === "number") out.apartTogether = result.apartTogether;
    return out;
  });
}

/** The one line after a run. The last sentence exists only for a holder of GROUP_SEPARATION_MANAGE (DEC-123 §7). */
export function autoAssignMessage(result: AutoAssignResult): string {
  if (result.placed === 0) return "미배정 참가자가 없어요.";
  const count = result.placed.toLocaleString("ko-KR");
  const line =
    result.method === "RULE"
      ? `${count}명을 기본 규칙으로 나눴어요. 고친 뒤 공개해 주세요.`
      : `${count}명을 조에 나눴어요. 고친 뒤 공개해 주세요.`;
  return result.apartTogether && result.apartTogether > 0
    ? `${line} 같은 조를 피하지 못한 짝이 ${result.apartTogether}쌍 있어요.`
    : line;
}

/** Whether every group has its leader (DEC-103 §3): auto assignment needs one in each group. */
export function leadersReady(groups: Group[], people: BoardParticipant[]): boolean {
  if (groups.length === 0) return false;
  const led = new Set(people.filter((person) => person.leader && person.groupId !== null).map((person) => person.groupId));
  return groups.every((group) => led.has(group.groupId));
}
