import { primaryAssignee, type TaskListItem } from "../api/tasks";

/** 담당자 색의 수. tokens.css의 `--color-task-owner-1-*` … `-7-*`와 맞춘다. */
export const OWNER_COLORS = 7;

/** userId 한 개의 자리(0…OWNER_COLORS-1). 같은 사람은 어디서나 같은 자리에서 시작한다. */
function home(userId: string): number {
  let hash = 0;
  for (const char of userId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % OWNER_COLORS;
}

/**
 * 담당자별 색 번호(1…OWNER_COLORS). 행사 운영자 목록(과 업무에 남은 담당자)을 userId 순으로 돌며 각자
 * 자기 자리를 쓰고, 이미 누가 썼으면 다음 빈 자리를 쓴다. 그래서 운영자가 7명까지는 서로 겹치지 않고,
 * 운영자가 늘거나 줄어도 다른 사람의 색은 거의 그대로다. 8명째부터는 자기 자리를 함께 쓴다.
 */
export function ownerColors(userIds: Iterable<string>): Map<string, number> {
  const colors = new Map<string, number>();
  const taken = new Set<number>();
  for (const userId of [...new Set(userIds)].sort()) {
    let slot = home(userId);
    if (taken.size < OWNER_COLORS) {
      while (taken.has(slot)) slot = (slot + 1) % OWNER_COLORS;
      taken.add(slot);
    }
    colors.set(userId, slot + 1);
  }
  return colors;
}

/** 업무 막대의 색: 주 담당자 색 번호, 주 담당자가 없으면 null(중립 회색). */
export function taskOwnerColor(task: TaskListItem, colors: ReadonlyMap<string, number>): number | null {
  const primary = primaryAssignee(task.assignees);
  if (!primary) return null;
  return colors.get(primary.userId) ?? home(primary.userId) + 1;
}
