import { apiRequest } from "./client";
import type { ItemPage } from "./types";

export type TaskStatus = "TODO" | "DOING" | "DONE" | "CANCELLED";

export type BlockedReason =
  | "FORBIDDEN"
  | "EVENT_ARCHIVED"
  | "TASK_CANCELLED"
  | "TASK_DONE"
  | "CHECKLIST_INCOMPLETE"
  | null;

export type TaskOutcome =
  | "UPDATED"
  | "NO_CHANGE"
  | "COMPLETED"
  | "ALREADY_DONE"
  | "REOPENED"
  | "ALREADY_OPEN"
  /** #999 checklist edits. */
  | "ADDED"
  | "DELETED"
  | null;

export type ChecklistItem = {
  itemId: string;
  label: string;
  position: number;
  checked: boolean;
  checkedByUserId: string | null;
  checkedByDisplayName: string | null;
  checkedAt: string | null;
};

export type TaskActions = {
  canCheck: boolean;
  canComplete: boolean;
  canReopen: boolean;
  blockedReason: BlockedReason;
};

/**
 * One assignee of a task (#834): at most one 주 담당자 (`primary`) listed first, then 부담당자 by
 * name. Nobody assigned is an empty list.
 */
export type TaskAssignee = { userId: string; displayName: string; primary: boolean };

export function primaryAssignee(assignees: readonly TaskAssignee[]): TaskAssignee | null {
  return assignees.find((assignee) => assignee.primary) ?? null;
}

export function secondaryAssignees(assignees: readonly TaskAssignee[]): TaskAssignee[] {
  return assignees.filter((assignee) => !assignee.primary);
}

/**
 * One short line for lists: "김하나", "김하나 외 2명". When the primary left and only 부담당자 remain,
 * "부담당자 2명". Null when nobody is assigned.
 */
export function assigneeSummary(assignees: readonly TaskAssignee[]): string | null {
  const primary = primaryAssignee(assignees);
  const others = secondaryAssignees(assignees).length;
  if (primary) return others > 0 ? `${primary.displayName} 외 ${others}명` : primary.displayName;
  return others > 0 ? `부담당자 ${others}명` : null;
}

export type TaskProgress = {
  taskId: string;
  status: TaskStatus;
  version: number;
  checklist: { done: number; total: number; items: ChecklistItem[] };
  assignees: TaskAssignee[];
  completedByUserId: string | null;
  completedByDisplayName: string | null;
  completedAt: string | null;
  actions: TaskActions;
  outcome: TaskOutcome;
};

/** Optional period (#475): "YYYY-MM-DD". A due date alone is a one-day task; a start needs a due. */
export type TaskDates = { startDate: string | null; dueDate: string | null };

/**
 * Optional times on those dates (#833): "HH:mm" on a 10-minute step, Asia/Seoul wall clock like the dates.
 * A time needs its date; null is all day.
 */
export type TaskTimes = { startTime: string | null; dueTime: string | null };

/** Free multi-line text up to {@link TASK_DESCRIPTION_MAX}. Null when empty. Detail only; the list does not carry it. */
export const TASK_DESCRIPTION_MAX = 2000;

/** #1138: one importance mark (별표), not a priority scale. Toggled the same way on create and edit. */
export type TaskStar = { starred: boolean };

/** 팀 (#1273): the task's team, null (or absent from an older server) for the 준비팀. */
export type TaskTeam = { teamId?: string | null };

export type TaskDetail = TaskProgress & { title: string; description: string | null } & TaskDates & TaskTimes & TaskStar & TaskTeam;

export type TaskListItem = {
  taskId: string;
  title: string;
  status: TaskStatus;
  assignees: TaskAssignee[];
  checklist: { done: number; total: number };
  version: number;
} & TaskDates &
  TaskTimes &
  TaskStar;

/**
 * The list order with starred tasks first (#1138): within one group the starred ones go up and each
 * part keeps the order it came in. Stable.
 */
export function starredFirst<T extends TaskStar>(tasks: readonly T[]): T[] {
  return [...tasks.filter((task) => task.starred), ...tasks.filter((task) => !task.starred)];
}

/** The 준비팀's tasks, or with `team` one team's (#1273). A team STAFF always gets their own team's. */
export function listTasks(
  eventId: string,
  query: { page: number; size: number; team?: string },
): Promise<ItemPage<TaskListItem>> {
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks`, {
    query: query.team ? { page: query.page, size: query.size, team: query.team } : { page: query.page, size: query.size },
  });
}

export function createTask(
  eventId: string,
  input: {
    title: string;
    /** 주 담당자 (#834). 부담당자 need one. */
    primaryAssigneeUserId?: string | null;
    secondaryAssigneeUserIds?: string[];
    startDate?: string | null;
    dueDate?: string | null;
    startTime?: string | null;
    dueTime?: string | null;
    description?: string;
    /** Unchecked items created with the task (DEC-100). */
    checklist?: string[];
    /** #1138: sent only when on, so a plain create keeps its old body. */
    starred?: boolean;
    /** 팀 (#1273): sent only when one is picked; none is the 준비팀. */
    teamId?: string | null;
  },
): Promise<TaskDetail> {
  const body: {
    teamId?: string;
    title: string;
    primaryAssigneeUserId?: string;
    secondaryAssigneeUserIds?: string[];
    startDate?: string | null;
    dueDate?: string | null;
    startTime?: string | null;
    dueTime?: string | null;
    description?: string;
    checklist?: string[];
    starred?: boolean;
  } = { title: input.title };
  if (input.starred) body.starred = true;
  if (input.teamId) body.teamId = input.teamId;
  if (input.checklist && input.checklist.length > 0) body.checklist = input.checklist;
  if (input.primaryAssigneeUserId) {
    body.primaryAssigneeUserId = input.primaryAssigneeUserId;
    if (input.secondaryAssigneeUserIds && input.secondaryAssigneeUserIds.length > 0) {
      body.secondaryAssigneeUserIds = input.secondaryAssigneeUserIds;
    }
  }
  // Dates go only when set, so a plain create keeps its old body.
  if (input.startDate) body.startDate = input.startDate;
  if (input.dueDate) body.dueDate = input.dueDate;
  // A time goes only with its date (#833).
  if (input.startDate && input.startTime) body.startTime = input.startTime;
  if (input.dueDate && input.dueTime) body.dueTime = input.dueTime;
  if (input.description?.trim()) body.description = input.description;
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks`, { method: "POST", body });
}

export function getTask(eventId: string, taskId: string): Promise<TaskDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks/${taskId}`);
}

export function patchTask(
  eventId: string,
  taskId: string,
  /** #834: `primaryAssigneeUserId: null` also clears 부담당자; `secondaryAssigneeUserIds` replaces them. */
  input: {
    title?: string;
    primaryAssigneeUserId?: string | null;
    secondaryAssigneeUserIds?: string[];
    status?: "CANCELLED";
    startDate?: string | null;
    dueDate?: string | null;
    description?: string | null;
    startTime?: string | null;
    dueTime?: string | null;
    starred?: boolean;
    /** 팀 (#1273): moves the task; null is the 준비팀. Assignees outside the team drop off. */
    teamId?: string | null;
  },
): Promise<TaskDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks/${taskId}`, {
    method: "PATCH",
    body: input,
  });
}

export function deleteTask(eventId: string, taskId: string): Promise<void> {
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks/${taskId}`, { method: "DELETE" });
}

export function setItemChecked(
  eventId: string,
  taskId: string,
  itemId: string,
  checked: boolean,
): Promise<TaskProgress> {
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks/${taskId}/items/${itemId}`, {
    method: "PUT",
    body: { checked },
  });
}

/** Same limits as {@link createTask}'s `checklist` (DEC-100, #999). */
export const CHECKLIST_MAX = 20;
export const CHECKLIST_LABEL_MAX = 200;

/** #999: adds one unchecked item after the last. TASK_WRITE or an assignee; a done task is locked. */
export function addChecklistItem(eventId: string, taskId: string, label: string): Promise<TaskProgress> {
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks/${taskId}/items`, {
    method: "POST",
    body: { label },
  });
}

export function renameChecklistItem(eventId: string, taskId: string, itemId: string, label: string): Promise<TaskProgress> {
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks/${taskId}/items/${itemId}`, {
    method: "PATCH",
    body: { label },
  });
}

export function deleteChecklistItem(eventId: string, taskId: string, itemId: string): Promise<TaskProgress> {
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks/${taskId}/items/${itemId}`, { method: "DELETE" });
}

export function completeTask(eventId: string, taskId: string, version: number): Promise<TaskProgress> {
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks/${taskId}/complete`, {
    method: "POST",
    body: { version },
  });
}

export function reopenTask(
  eventId: string,
  taskId: string,
  input: { version: number; reason?: string },
): Promise<TaskProgress> {
  const body: { version: number; reason?: string } = { version: input.version };
  if (input.reason) body.reason = input.reason;
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks/${taskId}/reopen`, {
    method: "POST",
    body,
  });
}
