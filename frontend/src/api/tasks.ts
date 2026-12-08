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

/** One assignee of a task (#834). A task can have several, listed by name; none is an empty list. */
export type TaskAssignee = { userId: string; displayName: string };

/** Names joined for one line ("김하나, 이두리"), or null when nobody is assigned. */
export function assigneeNames(assignees: readonly TaskAssignee[]): string | null {
  return assignees.length > 0 ? assignees.map((assignee) => assignee.displayName).join(", ") : null;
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

export type TaskDetail = TaskProgress & { title: string } & TaskDates;

export type TaskListItem = {
  taskId: string;
  title: string;
  status: TaskStatus;
  assignees: TaskAssignee[];
  checklist: { done: number; total: number };
  version: number;
} & TaskDates;

export function listTasks(
  eventId: string,
  query: { page: number; size: number },
): Promise<ItemPage<TaskListItem>> {
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks`, {
    query: { page: query.page, size: query.size },
  });
}

export function createTask(
  eventId: string,
  input: {
    title: string;
    /** Operators to assign (#834). Leave out or pass [] for none. */
    assigneeUserIds?: string[];
    startDate?: string | null;
    dueDate?: string | null;
    /** Unchecked items created with the task (DEC-100). */
    checklist?: string[];
  },
): Promise<TaskDetail> {
  const body: {
    title: string;
    assigneeUserIds?: string[];
    startDate?: string | null;
    dueDate?: string | null;
    checklist?: string[];
  } = { title: input.title };
  if (input.checklist && input.checklist.length > 0) body.checklist = input.checklist;
  if (input.assigneeUserIds && input.assigneeUserIds.length > 0) body.assigneeUserIds = input.assigneeUserIds;
  // Dates go only when set, so a plain create keeps its old body.
  if (input.startDate) body.startDate = input.startDate;
  if (input.dueDate) body.dueDate = input.dueDate;
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks`, { method: "POST", body });
}

export function getTask(eventId: string, taskId: string): Promise<TaskDetail> {
  return apiRequest(`/api/v1/operator/events/${eventId}/tasks/${taskId}`);
}

export function patchTask(
  eventId: string,
  taskId: string,
  /** `assigneeUserIds` replaces the whole set; [] clears it (#834). */
  input: { title?: string; assigneeUserIds?: string[]; status?: "CANCELLED"; startDate?: string | null; dueDate?: string | null },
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
