import { isApiError } from "../api/errors";
import type { LifecycleStatus } from "../api/events";
import { showsUnpublished } from "./boardPublication";
import { formatPublishedAt } from "./eventFormat";
import { withJosa } from "./josa";

/**
 * 조 편성·숙소·차량 편성판이 함께 쓰는 안내 문구(#1147). 화면마다 다른 것은 낱말뿐이라 `BoardWords`로 받는다.
 */

/** 화면 위 알림 한 줄. */
export type Notice = { tone: "success" | "info" | "error"; text: string };

/** `subject`: 바꾸는 대상이자 권한 이름("조 편성", "숙소", "차량"). `board`: 판 이름("편성판", "배정판"). */
export type BoardWords = { subject: string; board: string };

export function count(value: number): string {
  return value.toLocaleString("ko-KR");
}

/** The one line under the head (#496): unpublished changes first, otherwise when it was last published. */
export function publicationHint(board: {
  eventStatus: LifecycleStatus;
  publication: { hasUnpublishedChanges: boolean; lastPublishedAt: string | null; lastPublishedByDisplayName: string | null };
}): string | null {
  const { lastPublishedAt, lastPublishedByDisplayName } = board.publication;
  if (showsUnpublished(board.eventStatus, board.publication)) return "참가자에게 아직 공개하지 않은 변경이 있어요.";
  if (!lastPublishedAt) return null;
  return `마지막 공개 ${formatPublishedAt(lastPublishedAt)}${lastPublishedByDisplayName ? ` · ${lastPublishedByDisplayName}` : ""}.`;
}

export function blockedReason(words: BoardWords, status: LifecycleStatus, mayWrite: boolean, permissionsPending: boolean): string | null {
  const what = withJosa(words.subject, "을/를");
  if (status === "ENDED") return `종료한 행사라 ${what} 바꿀 수 없어요. ${words.board}은 볼 수 있어요.`;
  if (status === "ARCHIVED") return `보관한 행사라 ${what} 바꿀 수 없어요. ${words.board}은 볼 수 있어요.`;
  if (permissionsPending) return null;
  if (!mayWrite) return `${words.subject} 권한이 없어 ${words.board}만 볼 수 있어요. 행사 Owner에게 권한을 요청해 주세요.`;
  return null;
}

export function commonFailure(words: BoardWords, error: unknown): string | null {
  if (isApiError(error, "EVENT_ENDED")) return "종료한 행사라 저장하지 않았어요.";
  if (isApiError(error, "EVENT_ARCHIVED")) return "보관한 행사라 저장하지 않았어요.";
  if (isApiError(error, "FORBIDDEN")) return `${words.subject} 권한이 없어 저장하지 않았어요.`;
  if (isApiError(error, "NETWORK_ERROR", "UNEXPECTED") || (isApiError(error) && error.status >= 500)) {
    return `결과를 확인하지 못했어요. ${words.board}을 다시 불러왔으니 바꾼 내용이 맞는지 확인해 주세요.`;
  }
  return null;
}

/** 미배정 풀 제목. 숙소의 "다시 볼 참가자"는 숙소 화면이 먼저 고른다. */
export function poolTitle(assignment: string): string {
  if (assignment === "unassigned") return "미배정 참가자";
  if (assignment === "assigned") return "배정된 참가자";
  return "참가자";
}
