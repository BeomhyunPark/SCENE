import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { isApiError } from "../../api/errors";
import { queryKeys } from "../../api/queryKeys";
import { respondSurvey, type ParticipantSurvey } from "../../api/survey";
import { Button } from "../Button";
import { AnswerInput } from "../apply/AnswerInput";
import { toAnswerItems, toRawAnswers } from "../apply/answerModel";
import { useAnswerDraft } from "../apply/useAnswerDraft";
import { EmptyNote } from "./HomeCard";
import { useParticipantFeed } from "./participantFeed";
import { participantPath } from "./participantTabs";
import { useParticipantSurveyQuery } from "./surveyQuery";
import { sentenceLines } from "../sentenceLines";

/**
 * Answer the survey (DEC-116 §4) with the registration form's inputs and checks. A closed survey shows
 * the person's own answers read-only; there is nothing else to see.
 */
export function SurveyScreen() {
  const { eventId } = useParticipantFeed();
  const query = useParticipantSurveyQuery(eventId);
  if (query.isPending) return <EmptyNote>불러오는 중이에요.</EmptyNote>;
  if (query.isError) return <EmptyNote>설문을 불러오지 못했어요.</EmptyNote>;
  const survey = query.data;
  if (!survey) return <EmptyNote>지금은 설문이 없어요.</EmptyNote>;
  return <SurveyForm key={survey.response?.updatedAt ?? "new"} eventId={eventId} survey={survey} />;
}

function SurveyForm({ eventId, survey }: { eventId: string; survey: ParticipantSurvey }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fields = survey.questions;
  const draft = useAnswerDraft(fields, survey.response ? toRawAnswers(fields, survey.response.answers) : {});
  const [failure, setFailure] = useState<string | null>(null);
  const home = participantPath(eventId, "home");
  const save = useMutation({
    mutationFn: () => respondSurvey(toAnswerItems(fields, draft.values)),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.participantSurvey(eventId), saved);
      navigate(home);
    },
    onError: (error) => {
      if (isApiError(error, "SURVEY_CLOSED")) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.participantSurvey(eventId) });
        setFailure("설문이 닫혔어요.");
      } else if (isApiError(error, "APPLICATION_VALIDATION_FAILED")) {
        draft.setShowAll(true);
        setFailure("입력 내용을 확인해 주세요.");
      } else {
        setFailure("저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
      }
    },
  });

  return (
    <div className="participant-tab">
      <h1 className="participant-tab__title">설문</h1>
      <form
        className="participant-gate__form participant-tab__form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (save.isPending || !survey.open) return;
          setFailure(null);
          if (draft.firstProblem) {
            draft.setShowAll(true);
            document.getElementById(`field-${draft.firstProblem.fieldId}`)?.focus();
            return;
          }
          save.mutate();
        }}
      >
        <fieldset className="participant-gate__fields" disabled={!survey.open}>
          {draft.shown.map((field) => (
            <AnswerInput key={field.fieldId} {...draft.inputProps(field)} />
          ))}
        </fieldset>
        {failure ? (
          <p className="participant-gate__error" role="alert">
            {sentenceLines(failure)}
          </p>
        ) : null}
        <div className="participant-gate__actions">
          {survey.open ? (
            <Button type="submit" variant="primary" size={40} block loading={save.isPending}>
              {survey.response ? "저장하기" : "제출하기"}
            </Button>
          ) : null}
          <Link className="scene-button scene-button--secondary scene-button--size-40" to={home}>
            홈으로
          </Link>
        </div>
      </form>
    </div>
  );
}
