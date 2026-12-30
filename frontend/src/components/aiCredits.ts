import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../api/queryKeys";

/** After an AI call (answered or refused): the line reads the server again. */
export function useRefreshAiCredits(eventId: string): () => void {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: queryKeys.aiCredits(eventId) });
}

/** The same where there is no event yet (DEC-191). */
export function useRefreshSpaceAiCredits(spaceId: string): () => void {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: queryKeys.spaceAiCredits(spaceId) });
}

/** The text for a call refused because the month is used up. */
export const AI_CREDITS_EXHAUSTED_TEXT = "이번 달 AI 크레딧을 다 썼어요.";
