import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 회고 "AI로 초안 생성" (DEC-101, api.md "회고 초안"). `available` is false when the server has no AI key;
 * the retrospective screen then shows no button. The draft is never stored: the editor shows it and
 * the operator saves as usual.
 */
export function getRetrospectiveDraftAvailable(signal?: AbortSignal): Promise<boolean> {
  return apiRequest<unknown>("/api/v1/operator/retrospective-draft", { signal }).then((value) => {
    const info = value as { available?: unknown } | null;
    return typeof info === "object" && info !== null && info.available === true;
  });
}

export function draftRetrospective(eventId: string): Promise<string> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/retrospective-draft`, { method: "POST" }).then(
    (value) => {
      const draft = value as { text?: unknown } | null;
      if (typeof draft !== "object" || draft === null || typeof draft.text !== "string" || draft.text.length === 0) {
        throw new ApiError({ status: 200, code: "UNEXPECTED" });
      }
      return draft.text;
    },
  );
}
