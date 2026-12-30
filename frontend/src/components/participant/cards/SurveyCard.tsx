import { Link } from "react-router";
import { HomeCard } from "../HomeCard";
import { useParticipantFeed } from "../participantFeed";
import { surveyPath, useParticipantSurveyQuery } from "../surveyQuery";

/**
 * 설문 (DEC-116): only while the survey is open. Before answering it offers "답하기", after it "수정하기"
 * (answers can change until the survey closes). No survey, or a closed one, has no card.
 */
export function SurveyCard() {
  const { eventId } = useParticipantFeed();
  const query = useParticipantSurveyQuery(eventId);
  const survey = query.data;
  if (!survey?.open) return null;
  const answered = survey.response !== null;
  return (
    <HomeCard title="설문">
      {answered ? <p className="participant-card__meta">답했어요.</p> : null}
      <Link className="scene-button scene-button--primary scene-button--size-40" to={surveyPath(eventId)}>
        {answered ? "수정하기" : "답하기"}
      </Link>
    </HomeCard>
  );
}
