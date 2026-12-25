import { apiEvents, apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 준비 업무 "AI에게 추천받기" (DEC-100, api.md "준비 업무 추천"). `available` is false when the server has
 * no AI key; the panel then shows no button. Nothing is stored: the operator picks, and the picked
 * ones are created with the ordinary `createTask` (checklist and dueDate included).
 */
export type TaskSuggestionDraft = { title: string; checklist: string[]; dueDate: string | null };

export function getTaskSuggestAvailable(signal?: AbortSignal): Promise<boolean> {
  return apiRequest<unknown>("/api/v1/operator/task-suggest", { signal }).then((value) => {
    const info = value as { available?: unknown } | null;
    return typeof info === "object" && info !== null && info.available === true;
  });
}

/**
 * Asks for suggestions and hands each one to `onDraft` as soon as the AI has written it (#1363).
 * Rejects when the answer did not come whole, also after some drafts; those stay usable.
 */
export async function requestTaskSuggestions(eventId: string, onDraft: (draft: TaskSuggestionDraft) => void): Promise<void> {
  let whole = false;
  await apiEvents(
    `/api/v1/operator/events/${eventId}/task-suggest/stream`,
    ({ event, data }) => {
      if (event === "task") onDraft(toDraft(data));
      if (event === "done") whole = true;
    },
    { method: "POST" },
  );
  if (!whole) throw new ApiError({ status: 200, code: "AI_FAILED" });
}

function toDraft(value: unknown): TaskSuggestionDraft {
  const item = value as Partial<TaskSuggestionDraft> | null;
  if (
    typeof item !== "object" ||
    item === null ||
    typeof item.title !== "string" ||
    !Array.isArray(item.checklist) ||
    !item.checklist.every((label) => typeof label === "string") ||
    (item.dueDate !== null && typeof item.dueDate !== "string")
  ) {
    throw new ApiError({ status: 200, code: "UNEXPECTED" });
  }
  return { title: item.title, checklist: item.checklist, dueDate: item.dueDate };
}

/**
 * #1072 "AI로 체크리스트 추천" on the task detail: labels for one task, from its title and description.
 * Nothing is stored; the picked ones go through `addChecklistItem`.
 */
export function requestChecklistSuggestions(eventId: string, taskId: string): Promise<string[]> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/tasks/${taskId}/checklist-suggest`, { method: "POST" }).then(toLabels);
}

/** #1459: the same for a task still being written on the create screen, from what is typed so far. */
export function requestDraftChecklistSuggestions(
  eventId: string,
  draft: { title: string; description: string; checklist: string[]; teamId: string | null },
): Promise<string[]> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/tasks/checklist-suggest`, { method: "POST", body: draft }).then(toLabels);
}

function toLabels(value: unknown): string[] {
  const items = (value as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || !items.every((label) => typeof label === "string")) {
    throw new ApiError({ status: 200, code: "UNEXPECTED" });
  }
  return items as string[];
}
