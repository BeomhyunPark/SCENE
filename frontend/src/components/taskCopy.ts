import type { BlockedReason, TaskStatus } from "../api/tasks";
import { clockText, TASK_TIMES } from "./taskMonth";

export function taskStatusLabel(status: TaskStatus): string {
  if (status === "TODO") return "시작 전";
  if (status === "DOING") return "진행 중";
  if (status === "DONE") return "완료";
  return "취소됨";
}

export function blockedCopy(reason: BlockedReason): string | null {
  if (reason === "FORBIDDEN") return "이 할 일을 바꿀 권한이 없어요.";
  if (reason === "EVENT_ARCHIVED") return "보관한 행사는 바꿀 수 없어요.";
  if (reason === "TASK_CANCELLED") return "취소된 할 일이에요.";
  if (reason === "TASK_DONE") return "끝난 할 일이에요. 다시 진행으로 돌리면 바꿀 수 있어요.";
  if (reason === "CHECKLIST_INCOMPLETE") return "체크 항목을 모두 확인해야 완료할 수 있어요.";
  return null;
}

export const taskFieldCopy: Record<string, string> = {
  title: "제목을 확인해 주세요.",
  primaryAssigneeUserId: "주 담당자를 확인해 주세요.",
  secondaryAssigneeUserIds: "부담당자를 확인해 주세요. 부담당자는 주 담당자가 있을 때만 정할 수 있어요.",
  version: "다른 사람이 먼저 바꿨어요. 새로 불러온 뒤 다시 시도해 주세요.",
  reason: "사유를 확인해 주세요.",
  description: "내용을 확인해 주세요. 2,000자까지 적을 수 있어요.",
  startDate: "시작일을 확인해 주세요.",
  dueDate: "마감일을 확인해 주세요. 시작일을 정했다면 마감일도 정해야 하고, 마감일은 시작일 이후여야 해요.",
  startTime: "시작 시각을 확인해 주세요.",
  label: "항목 이름을 확인해 주세요. 200자까지 적을 수 있어요.",
  checklist: "체크리스트는 20개까지 넣을 수 있어요.",
  dueTime: "마감 시각을 확인해 주세요. 같은 날이면 시작 시각 이후여야 해요.",
};

/** 시각 칸의 선택지 (#833): 10분 단위. 시각이 없는 업무는 종일 체크로 정한다. */
export const taskClockOptions: readonly { value: string; label: string }[] = TASK_TIMES.map((time) => ({ value: time, label: clockText(time) }));
