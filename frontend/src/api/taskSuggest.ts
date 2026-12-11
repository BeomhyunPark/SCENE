import { apiRequest } from "./client";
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

export function requestTaskSuggestions(eventId: string): Promise<TaskSuggestionDraft[]> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/task-suggest`, { method: "POST" }).then((value) => {
    const list = (value as { suggestions?: unknown } | null)?.suggestions;
    if (!Array.isArray(list)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
    return list.map((entry) => {
      const item = entry as Partial<TaskSuggestionDraft> | null;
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
    });
  });
}

/**
 * #1072 "AI로 체크리스트 추천" on the task detail: labels for one task, from its title and description.
 * Nothing is stored; the picked ones go through `addChecklistItem`.
 */
export function requestChecklistSuggestions(eventId: string, taskId: string): Promise<string[]> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/tasks/${taskId}/checklist-suggest`, { method: "POST" }).then(
    (value) => {
      const items = (value as { items?: unknown } | null)?.items;
      if (!Array.isArray(items) || !items.every((label) => typeof label === "string")) {
        throw new ApiError({ status: 200, code: "UNEXPECTED" });
      }
      return items as string[];
    },
  );
}
