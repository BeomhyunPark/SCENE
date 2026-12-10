import { useQuery } from "@tanstack/react-query";
import { isApiError } from "../../api/errors";
import { queryKeys } from "../../api/queryKeys";
import { getParticipantSurvey } from "../../api/survey";
import { participantCardQuery } from "./updateTargets";

/**
 * `GET /participant/survey` (DEC-116). Under the home key, so opening or closing (`updates.home`)
 * reloads it. `404` means there is no survey to show; the card hides and is not an error. A lost
 * session is left to the other cards' guard, so a survey read never signs the person out by itself.
 */
export function useParticipantSurveyQuery(eventId: string) {
  const query = useQuery({
    queryKey: queryKeys.participantSurvey(eventId),
    queryFn: async ({ signal }) => {
      try {
        return await getParticipantSurvey(signal);
      } catch (error) {
        if (isApiError(error, "RESOURCE_NOT_FOUND")) return null;
        throw error;
      }
    },
    ...participantCardQuery,
  });
  return query;
}

/** The survey's own address; it stays under the 홈 tab like 숙소 and 알림함. */
export function surveyPath(eventId: string): string {
  return `/participate/${eventId}/survey`;
}
