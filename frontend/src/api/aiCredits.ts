import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * AI credits left this month (#857, api.md "AI 크레딧"). The pool is the space's (church's); every AI
 * button of every event in it draws from it. `resetsOn` is the space's next billing day (Korean date).
 */
export type AiCredits = { limit: number; used: number; remaining: number; resetsOn: string };

export function getAiCredits(eventId: string, signal?: AbortSignal): Promise<AiCredits> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/ai-credits`, { signal }).then(parseCredits);
}

/** The same before there is an event (DEC-191): the balance of AI 사용 내역. */
export function getSpaceAiCredits(spaceId: string, signal?: AbortSignal): Promise<AiCredits> {
  return apiRequest<{ balance?: unknown } | null>("/api/v1/operator/ai-usage", { query: { spaceId, limit: 1 }, signal }).then((page) => parseCredits(page?.balance));
}

function parseCredits(value: unknown): AiCredits {
  const credits = value as Partial<AiCredits> | null | undefined;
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
}
