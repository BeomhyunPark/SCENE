import type { CancelResult, CheckInResult } from "../api/checkIns";
import { roomNoticeSuffix } from "../api/deskRoom";
import { formatPublishedAt } from "./eventFormat";
import { participantLabelIn } from "./participantLabel";

/** The one line the desk reads after an action, shared by 현장 운영 and 접수 연습 (DEC-192). */
export type Notice = { tone: "success" | "info" | "error"; text: string };

export function checkInNotice(result: CheckInResult, cohortWord?: string): Notice {
  const name = participantLabelIn(result.participant, cohortWord);
  if (result.result === "ALREADY_CHECKED_IN") {
    const by = result.checkIn.checkedInByDisplayName ? ` · ${result.checkIn.checkedInByDisplayName}` : "";
    return {
      tone: "info",
      text: `${name} 님은 이미 체크인했어요 (${formatPublishedAt(result.checkIn.checkedInAt, new Date())}${by}).${roomNoticeSuffix(result.room, result.lodging)}`,
    };
  }
  // 방 (G5 #460): the desk can tell the room right after the check-in.
  return { tone: "success", text: `${name} 님을 체크인했어요.${roomNoticeSuffix(result.room, result.lodging)}` };
}

export function cancelNotice(result: CancelResult, name: string): Notice {
  if (result.result === "ALREADY_CANCELLED") return { tone: "info", text: `${name} 님의 체크인은 이미 취소했어요.` };
  return { tone: "success", text: `${name} 님의 체크인을 취소했어요.` };
}
