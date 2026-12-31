import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { ProtectedDownloadDialog } from "./ProtectedDownloadDialog";
import { saveFile } from "./saveFile";
import { QuestionEditor } from "./formBuilder/QuestionEditor";
import { typeLabel, draftFromField, emptyDraft, isConditionTarget, toInput, type QuestionDraft } from "./formBuilder/questionDraft";
import { RetryButton } from "./RetryButton";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import type { FormField } from "../api/forms";
import { getMyPermissions } from "../api/operators";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getMe } from "../api/session";
import {
  closeSurvey,
  exportSurvey,
  getSurvey,
  getSurveyResults,
  openSurvey,
  saveSurveyQuestions,
  toQuestionInput,
  type Survey,
  type SurveyQuestionInput,
  type SurveyQuestionResult,
} from "../api/survey";
import "./EventFlow.css";
import "./EventRegistrationSetup.css";
import "./formBuilder/QuestionEditor.css";
import "./EventSurvey.css";
import { sentenceLines } from "./sentenceLines";

export function EventSurvey() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <SurveyBody event={event} spaceName={spaceName} />}
    </EventScreen>
  );
}

const STATUS_LABEL: Record<Survey["status"], string> = { DRAFT: "준비 중", OPEN: "받는 중", CLOSED: "닫힘" };

/**
 * Post-event survey (DEC-116). The questions reuse the form's editor; each save sends the whole list
 * with the version it started from. Opening needs an ENDED event; results carry no names.
 */
function SurveyBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const queryClient = useQueryClient();
  const survey = useQuery({ queryKey: queryKeys.survey(eventId), queryFn: ({ signal }) => getSurvey(eventId, signal) });
  const results = useQuery({
    queryKey: queryKeys.surveyResults(eventId),
    queryFn: ({ signal }) => getSurveyResults(eventId, signal),
    enabled: (survey.data?.responseCount ?? 0) > 0,
  });
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
  });
  const canEdit = (permissions.data?.effective.includes("EVENT_UPDATE") ?? false) && event.lifecycleStatus !== "ARCHIVED";
  const ended = event.lifecycleStatus === "ENDED";
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<"open" | "close" | null>(null);
  const [downloading, setDownloading] = useState(false);

  const stored = (next: Survey) => {
    queryClient.setQueryData(queryKeys.survey(eventId), next);
    void queryClient.invalidateQueries({ queryKey: queryKeys.surveyResults(eventId) });
  };
  const fail = (failure: unknown) => {
    if (isApiError(failure, "CONCURRENT_MODIFICATION")) setError("다른 운영자가 먼저 고쳤어요. 최신 내용을 불러왔어요.");
    else if (isApiError(failure, "FIELD_LOCKED")) setError("응답을 받은 뒤에는 유형 변경, 보기 삭제, 표시 조건 변경, 문항 삭제를 할 수 없어요.");
    else if (isApiError(failure, "INVALID_STATE_TRANSITION", "EVENT_ARCHIVED")) setError("지금 행사 상태에서는 할 수 없어요.");
    else setError("저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
    if (isApiError(failure, "CONCURRENT_MODIFICATION")) void reloadQuery(survey);
  };
  const save = useMutation({
    mutationFn: (questions: SurveyQuestionInput[]) =>
      saveSurveyQuestions(eventId, { questions, expectedVersion: survey.data?.version ?? 0 }),
    onSuccess: (next) => {
      stored(next);
      setEditing(null);
      setError("");
    },
    onError: fail,
  });
  const toggle = useMutation({
    mutationFn: (action: "open" | "close") => (action === "open" ? openSurvey(eventId) : closeSurvey(eventId)),
    onSuccess: (next) => {
      stored(next);
      setConfirm(null);
      setError("");
    },
    onError: (failure) => {
      setConfirm(null);
      // Only opening can be refused this way: participant sessions are already gone.
      if (isApiError(failure, "EVENT_ENDED")) setError("참가자 접속 기간이 지나 설문을 열 수 없어요.");
      else fail(failure);
    },
  });

  const data = survey.data;
  const questions = data?.questions ?? [];
  const pending = save.isPending || toggle.isPending;

  function saveQuestion(draft: QuestionDraft, field: FormField | null) {
    const input = toInput(draft);
    const next: SurveyQuestionInput = {
      ...(field ? { fieldId: field.fieldId } : {}),
      label: input.label ?? draft.label,
      answerType: input.answerType ?? draft.answerType,
      required: input.required ?? false,
      description: input.description ?? null,
      config: input.config,
      showWhen: input.showWhen ?? null,
    };
    const list = questions.map(toQuestionInput);
    save.mutate(field ? list.map((item) => (item.fieldId === field.fieldId ? next : item)) : [...list, next]);
  }

  function move(index: number, by: number) {
    const list = questions.map(toQuestionInput);
    const [item] = list.splice(index, 1);
    list.splice(index + by, 0, item);
    save.mutate(list);
  }

  function remove(field: FormField) {
    save.mutate(questions.filter((item) => item.fieldId !== field.fieldId).map(toQuestionInput));
  }

  const period = { startDate: event.startDate, endDate: event.endDate };

  return (
    <OperatorShell
      title="설문"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${eventId}`}
      framed
      leading={<BackLink to={`/events/${eventId}/retrospective`} label="회고" />}
    >
      <div className="event-flow survey">
        {survey.isPending ? <p className="event-flow__body">불러오는 중이에요.</p> : null}
        {survey.isError ? (
          <>
            <p className="event-flow__body">불러오지 못했어요.</p>
            <RetryButton onClick={() => reloadQuery(survey)}>다시 시도</RetryButton>
          </>
        ) : null}
        {data ? (
          <div className="survey__status">
            <span className="registration-setup__chip">{STATUS_LABEL[data.status]}</span>
            <span className="event-flow__meta">
              응답 {data.responseCount} / {data.participantCount}명
            </span>
            {canEdit && data.status !== "OPEN" && ended ? (
              <Button type="button" variant="primary" size={32} disabled={pending} onClick={() => setConfirm("open")}>
                설문 열기
              </Button>
            ) : null}
            {canEdit && data.status === "OPEN" ? (
              <Button type="button" variant="secondary" size={32} disabled={pending} onClick={() => setConfirm("close")}>
                설문 닫기
              </Button>
            ) : null}
          </div>
        ) : null}
        {data && canEdit && !ended && data.status !== "OPEN" ? (
          <p className="event-flow__meta">행사를 종료한 뒤에 열 수 있어요.</p>
        ) : null}
        {error ? (
          <p className="event-flow__alert" role="alert">
            {sentenceLines(error)}
          </p>
        ) : null}
        {data ? (
          <div className="registration-setup__grid">
            <section className="registration-setup__panel registration-setup__panel--half" aria-labelledby="survey-questions-title">
              <div className="registration-setup__heading">
                <h3 id="survey-questions-title">문항</h3>
                <span>{questions.length}개</span>
              </div>
              <ul className="registration-setup__fields">
                {questions.map((field, index) =>
                  editing === field.fieldId ? (
                    <li key={field.fieldId}>
                      <QuestionEditor
                        initial={draftFromField(field)}
                        isNew={false}
                        locked={data.locked}
                        incoming="응답"
                        period={period}
                        targets={questions.slice(0, index).filter(isConditionTarget)}
                        pending={pending}
                        serverError=""
                        onSave={(draft) => saveQuestion(draft, field)}
                        onCancel={() => setEditing(null)}
                      />
                    </li>
                  ) : (
                    <li key={field.fieldId} className="registration-setup__question">
                      <div className="registration-setup__summary">
                        <span className="registration-setup__label">{field.label}</span>
                        <span className="registration-setup__chip">{typeLabel(field)}</span>
                        {field.required ? <span className="registration-setup__chip">필수</span> : null}
                      </div>
                      {canEdit && editing === null ? (
                        <div className="registration-setup__actions">
                          <Button
                            type="button"
                            variant="tertiary"
                            size={32}
                            aria-label={`${field.label} 위로`}
                            disabled={pending || index === 0}
                            onClick={() => move(index, -1)}
                          >
                            위로
                          </Button>
                          <Button type="button" variant="secondary" size={32} aria-label={`${field.label} 수정`} onClick={() => setEditing(field.fieldId)}>
                            수정
                          </Button>
                          {!data.locked && questions.length > 1 ? (
                            <Button
                              type="button"
                              variant="danger-outline"
                              size={32}
                              aria-label={`${field.label} 삭제`}
                              disabled={pending}
                              onClick={() => remove(field)}
                            >
                              삭제
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  ),
                )}
              </ul>
              {canEdit && editing === "new" ? (
                <QuestionEditor
                  initial={emptyDraft(period)}
                  isNew
                  locked={data.locked}
                  incoming="응답"
                  period={period}
                  targets={questions.filter(isConditionTarget)}
                  pending={pending}
                  serverError=""
                  onSave={(draft) => saveQuestion(draft, null)}
                  onCancel={() => setEditing(null)}
                />
              ) : null}
              {canEdit && editing === null ? (
                <div className="registration-setup__manual">
                  <Button type="button" variant="tertiary" size={40} onClick={() => setEditing("new")}>
                    문항 추가
                  </Button>
                </div>
              ) : null}
            </section>
            <section className="registration-setup__panel registration-setup__panel--half" aria-labelledby="survey-results-title">
              <div className="registration-setup__heading">
                <h3 id="survey-results-title">결과</h3>
                {data.responseCount > 0 ? (
                  <Button type="button" variant="secondary" size={32} onClick={() => setDownloading(true)}>
                    엑셀
                  </Button>
                ) : null}
              </div>
              {downloading ? (
                <ProtectedDownloadDialog
                  title="설문 응답을 다운로드할까요?"
                  onClose={() => setDownloading(false)}
                  onDownload={async (lock) => {
                    const file = await exportSurvey(eventId, lock);
                    saveFile(file.blob, file.fileName ?? "survey.xlsx");
                  }}
                />
              ) : null}
              {data.responseCount === 0 ? <p className="event-flow__meta">아직 응답이 없어요.</p> : null}
              {results.data ? <SurveyResultList questions={results.data.questions} /> : null}
              {results.isError ? <RetryButton onClick={() => reloadQuery(results)}>다시 시도</RetryButton> : null}
            </section>
          </div>
        ) : null}
      </div>
      {confirm ? (
        <ConfirmDialog
          title={confirm === "open" ? "설문을 열까요?" : "설문을 닫을까요?"}
          onClose={() => setConfirm(null)}
          dismiss="돌아가기"
          dismissDisabled={toggle.isPending}
          actions={
            <DialogAction variant="primary" loading={toggle.isPending} onClick={() => toggle.mutate(confirm)}>
              {confirm === "open" ? "열기" : "닫기"}
            </DialogAction>
          }
        >
          <p>{confirm === "open" ? "참가자에게 알림을 한 번 보내요." : "더 이상 응답을 받지 않아요."}</p>
        </ConfirmDialog>
      ) : null}
    </OperatorShell>
  );
}

/** Counts and texts per question, no names (DEC-116 §5). */
export function SurveyResultList({ questions }: { questions: SurveyQuestionResult[] }) {
  return (
    <ol className="survey__results">
      {questions.map((question) => (
        <li key={question.fieldId} className="survey__result">
          <p className="survey__question">
            {question.label}
            <span className="event-flow__meta"> · {question.answered}명</span>
          </p>
          {question.options ? <Bars items={question.options.map((option) => ({ label: option.label, count: option.count }))} /> : null}
          {question.yes !== null && question.no !== null ? (
            <Bars
              items={[
                { label: "예", count: question.yes },
                { label: "아니요", count: question.no },
              ]}
            />
          ) : null}
          {question.texts.length > 0 ? (
            <ul className="survey__texts">
              {question.texts.map((text, index) => (
                <li key={index}>{text}</li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function Bars({ items }: { items: { label: string; count: number }[] }) {
  const max = Math.max(1, ...items.map((item) => item.count));
  return (
    <ul className="survey__bars">
      {items.map((item) => (
        <li key={item.label} className="survey__bar">
          <span className="survey__bar-label">{item.label}</span>
          <span className="survey__bar-track" aria-hidden="true">
            <span className="survey__bar-fill" style={{ width: `${(item.count / max) * 100}%` }} />
          </span>
          <span className="survey__bar-count">{item.count}</span>
        </li>
      ))}
    </ul>
  );
}
