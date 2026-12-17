import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * AI credits left this month (#857, api.md "AI 크레딧"). The pool is the space's (church's); every AI
 * button of every event in it draws from it. `resetsOn` is the space's next billing day (Korean date).
 */
export type AiCredits = { limit: number; used: number; remaining: number; resetsOn: string };

export function getAiCredits(eventId: string, signal?: AbortSignal): Promise<AiCredits> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/ai-credits`, { signal }).then((value) => {
    const credits = value as Partial<AiCredits> | null;
    if (
      typeof credits !== "object" ||
      credits === null ||
      typeof credits.limit !== "number" ||
      typeof credits.used !== "number" ||
      typeof credits.remaining !== "number" ||
      typeof credits.resetsOn !== "string"
    ) {
      throw new ApiError({ status: 200, code: "UNEXPECTED" });
    }
    return { limit: credits.limit, used: credits.used, remaining: credits.remaining, resetsOn: credits.resetsOn };
  });
}
