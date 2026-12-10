import { useQuery } from "@tanstack/react-query";
import { ButtonLink } from "./ButtonLink";
import { queryKeys } from "../api/queryKeys";
import { getSurvey } from "../api/survey";
import "./EventSurvey.css";

/**
 * The survey on the retrospective screen (DEC-116): how many answered, and the way to the questions
 * and results. Operators read the results while writing the retrospective.
 */
export function SurveyLink({ eventId }: { eventId: string }) {
  const survey = useQuery({ queryKey: queryKeys.survey(eventId), queryFn: ({ signal }) => getSurvey(eventId, signal) });
  const data = survey.data;
  return (
    <div className="survey__status">
      <span className="event-flow__body">설문</span>
      {data && data.status !== "DRAFT" ? (
        <span className="event-flow__meta">
          응답 {data.responseCount} / {data.participantCount}명
        </span>
      ) : null}
      <ButtonLink variant="secondary" size={32} to={`/events/${eventId}/survey`}>
        {data && data.responseCount > 0 ? "결과 보기" : "문항 보기"}
      </ButtonLink>
    </div>
  );
}
