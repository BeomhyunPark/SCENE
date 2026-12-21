import { apiRequest } from "./client";
import { ApiError } from "./errors";
import type { AutoOptions, BoardParticipant, Group } from "./groups";
import { plain, type Say } from "./eventWords";

/**
 * 조 "자동 편성" (DEC-103, api.md "조 자동 편성"). Puts every unassigned participant into a group of
 * the working copy. `method` is `AI`, `RULE` (the server used its own distribution) or `NONE`
 * (nobody was unassigned). Nothing is published.
 */
export type AutoAssignResult = {
  placed: number;
  method: "AI" | "RULE" | "NONE";
  boardVersion: number;
  /** Pairs kept apart (DEC-125) this run left in one group. Only an operator with GROUP_SEPARATION_MANAGE gets it. */
  apartTogether?: number;
  /** People left unassigned because their pair leads or is deputy of every group (DEC-125 §2-1). Same holders only. */
  apartLeft?: number;
  /** People left unassigned because no group meets the options (DEC-126). Everyone gets it while an option is on. */
  conditionLeft?: number;
  /** 꼭 같은 조 people left unassigned: their bundle fits no group or is split over two (DEC-126 §11). */
  togetherLeft?: number;
  /** 꼭 같은 조 pairs put together against the options (DEC-126 §11). */
  togetherExceptions?: number;
};

/**
 * `options` (DEC-126) are saved for the event with the run, so every operator sees them next time. Without them the
 * server uses the saved ones.
 */
export function autoAssignGroups(
  eventId: string,
  expectedBoardVersion: number,
  options?: AutoOptions,
): Promise<AutoAssignResult> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/groups/auto-assign`, {
    method: "POST",
    body: options ? { expectedBoardVersion, options } : { expectedBoardVersion },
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
    if (typeof result.apartLeft === "number") out.apartLeft = result.apartLeft;
    if (typeof result.conditionLeft === "number") out.conditionLeft = result.conditionLeft;
    if (typeof result.togetherLeft === "number") out.togetherLeft = result.togetherLeft;
    if (typeof result.togetherExceptions === "number") out.togetherExceptions = result.togetherExceptions;
    return out;
  });
}

/**
 * The notice after a run, one sentence per line on screen (sentenceLines). The pair sentences exist only for a holder
 * of GROUP_SEPARATION_MANAGE (DEC-125 §7); the options sentence (DEC-126) never counts anyone left for a pair.
 */
export function autoAssignMessage(result: AutoAssignResult, t: Say = plain): string {
  const pairs: string[] = [];
  if (result.conditionLeft && result.conditionLeft > 0) {
    pairs.push(t`조건에 맞는 조가 없어 ${result.conditionLeft.toLocaleString("ko-KR")}명은 미배정으로 남겼어요.`);
  }
  if (result.togetherLeft && result.togetherLeft > 0) {
    pairs.push(t`함께 넣을 조가 없어 꼭 같은 조 ${result.togetherLeft.toLocaleString("ko-KR")}명은 미배정으로 남겼어요.`);
  }
  if (result.togetherExceptions && result.togetherExceptions > 0) {
    pairs.push(`조건 예외로 함께 넣은 짝이 ${result.togetherExceptions.toLocaleString("ko-KR")}쌍 있어요.`);
  }
  if (result.apartLeft && result.apartLeft > 0) pairs.push(t`조장·부조장과 짝이라 ${result.apartLeft}명은 미배정으로 남겼어요.`);
  if (result.apartTogether && result.apartTogether > 0) pairs.push(t`같은 조를 피하지 못한 짝이 ${result.apartTogether}쌍 있어요.`);
  if (result.placed === 0) {
    const none = result.method === "NONE" ? "미배정 참가자가 없어요." : t`조에 넣은 사람이 없어요.`;
    return [none, ...pairs].join(" ");
  }
  const count = result.placed.toLocaleString("ko-KR");
  const line =
    result.method === "RULE"
      ? `${count}명을 기본 규칙으로 나눴어요. 확인한 뒤 공개해 주세요.`
      : t`${count}명을 조에 나눴어요. 확인한 뒤 공개해 주세요.`;
  return [line, ...pairs].join(" ");
}

/** Whether every group has its leader (DEC-103 §3): auto assignment needs one in each group. */
export function leadersReady(groups: Group[], people: BoardParticipant[]): boolean {
  if (groups.length === 0) return false;
  const led = new Set(people.filter((person) => person.leader && person.groupId !== null).map((person) => person.groupId));
  return groups.every((group) => led.has(group.groupId));
}
