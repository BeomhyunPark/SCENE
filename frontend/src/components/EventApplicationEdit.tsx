import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { BackLink } from "./BackLink";
import { getApplication, reviseApplicationAnswers, type AnswerItem, type ApplicationDetail } from "../api/applications";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import { getForm, type FormField } from "../api/forms";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { toRawAnswers } from "./apply/answerModel";
import { EventScreen } from "./EventScreen";
import { applicantName } from "./eventFormat";
import { OperatorAnswerForm } from "./OperatorAnswerForm";
import { editBlocked, hasConsent, lockedFields, operatorFields, useEffectivePermissions, type EditNotice } from "./operatorAnswers";
import { OperatorShell } from "./OperatorShell";
import "./EventHome.css";
import { RetryButton } from "./RetryButton";
import { pastEndDate } from "./registrationPeriod";
import { eventTimeZone } from "./eventTimeZone";
import { sentenceLines } from "./sentenceLines";

/**
 * 신청 수정하기 (DEC-088 §2, A12 #462, #339): an operator changes a participant's answers, also after
 * applications and edits close. The save is a new revision that keeps the operator; the summary,
 * group board, CSV, table, meal counts and leader view follow it.
 */
export function EventApplicationEdit() {
  const { eventId = "", applicationId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <Edit event={event} spaceName={spaceName} applicationId={applicationId} />}
    </EventScreen>
  );
}

function Edit({ event, spaceName, applicationId }: { event: EventDetail; spaceName?: string; applicationId: string }) {
  const eventId = event.eventId;
  const detailPath = `/events/${eventId}/participants/${applicationId}`;
  const application = useQuery({
    queryKey: queryKeys.application(eventId, applicationId),
    queryFn: ({ signal }) => getApplication(eventId, applicationId, signal),
    retry: false,
  });
  const formId = application.data?.formId ?? "";
  const form = useQuery({
    queryKey: queryKeys.form(eventId, formId),
    queryFn: () => getForm(eventId, formId),
    enabled: formId.length > 0,
  });
  const { effective, pending } = useEffectivePermissions(eventId);
  const nameAnswer = application.data?.answers.find((answer) => answer.systemKey === "NAME");
  const name = applicantName(typeof nameAnswer?.value.text === "string" ? nameAnswer.value.text : null);

  let body: ReactNode = <p>불러오는 중이에요.</p>;
  if (isApiError(application.error, "FORBIDDEN")) {
    body = <p role="alert">{sentenceLines("신청을 고칠 권한이 없어요. 행사 Owner에게 요청해 주세요.")}</p>;
  } else if (application.isError || form.isError) {
    body = (
      <>
        <p role="alert">
          {isApiError(application.error, "RESOURCE_NOT_FOUND") ? "신청을 찾을 수 없어요." : "불러오지 못했어요."}
        </p>
        <RetryButton onClick={() => (application.isError ? reloadQuery(application) : reloadQuery(form))}>
          다시 시도
        </RetryButton>
      </>
    );
  } else if (application.data && form.data && !pending) {
    const blocked = editBlocked(event, application.data, effective);
    body = blocked ? (
      <p role="alert">{sentenceLines(blocked)}</p>
    ) : (
      <EditForm
        key={application.data.applicationId}
        event={event}
        application={application.data}
        formFields={form.data.fields}
        // Participants can edit while the event has not ended (DRAFT or ACTIVE, DEC-111), the form takes edits and its last day is not over (RegistrationWindow.editsOpen).
        participantCanEdit={form.data.acceptingEdits && (event.lifecycleStatus === "DRAFT" || event.lifecycleStatus === "ACTIVE") && !pastEndDate(event.endDate, new Date(), eventTimeZone(event))}
      />
    );
  }

  return (
    <OperatorShell
      title={`${name} 신청 수정하기`}
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${eventId}`}
      framed
      leading={
        <BackLink to={detailPath} label="신청 내용" />
      }
    >
      <div className="event-home">{body}</div>
    </OperatorShell>
  );
}

function EditForm({
  event,
  application,
  formFields,
  participantCanEdit,
}: {
  event: EventDetail;
  application: ApplicationDetail;
  formFields: FormField[];
  participantCanEdit: boolean;
}) {
  const eventId = event.eventId;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // A phone withheld without 연락처 보기 is shown locked and left out of the save; the server keeps it (#662).
  const { fields, locked } = useMemo(() => {
    const all = operatorFields(formFields);
    const locked = lockedFields(all, application);
    return { fields: all.filter((field) => !locked.includes(field)), locked };
  }, [formFields, application]);
  const initial = useMemo(
    () => toRawAnswers(fields, application.answers.filter((answer) => !answer.withheld).map((answer) => ({ fieldId: answer.fieldId, value: answer.value }))),
    [fields, application.answers],
  );
  const [failure, setFailure] = useState<ReactNode>(null);
  const [fieldErrors, setFieldErrors] = useState<Map<string, string>>(new Map());
  const phoneId = fields.find((field) => field.systemKey === "PHONE")?.fieldId;
  const detailPath = `/events/${eventId}/participants/${application.applicationId}`;

  const save = useMutation({
    mutationFn: (answers: AnswerItem[]) =>
      reviseApplicationAnswers(eventId, application.applicationId, { expectedRevision: application.revision, answers }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["events", eventId] });
      navigate(`/events/${eventId}/participants/${result.applicationId}`, {
        state: { edited: result.revised ? "saved" : "unchanged" } satisfies EditNotice,
      });
    },
  });

  return (
    <OperatorAnswerForm
      fields={fields}
      locked={locked}
      initial={initial}
      // One line, as O04-A01 (#497, #483 제안 16). DEC-088 결정 대기 1 (사용자 2026-11-25): 운영자 수정은 예외적인
      // 길이라 막지 않고 한 줄로 알린다 — while the participant can still edit, that line; after edits close, that
      // the operator still can. "운영자가 고침"·알림·집계가 따라감 moved to the saved notice on the detail; (필수) on
      // 이름·전화 says the rest may stay empty; the consent line sits under the questions.
      lead={<p>{participantCanEdit ? "참가자가 직접 고칠 수 있으면 참가자에게 맡겨 주세요." : "신청·수정을 닫은 뒤에도 고칠 수 있어요."}</p>}
      after={hasConsent(formFields) ? <p>동의 질문은 참가자가 답한 그대로 두어요.</p> : null}
      submitLabel="고친 내용 저장"
      pending={save.isPending}
      failure={failure}
      fieldErrors={fieldErrors}
      cancel={
        <Link className="scene-button scene-button--secondary scene-button--size-40" to={detailPath}>
          그만두기
        </Link>
      }
      onSubmit={(answers, draft) => {
        setFailure(null);
        setFieldErrors(new Map());
        save.mutate(answers, {
          onError: (error) => {
            if (isApiError(error, "CONCURRENT_MODIFICATION")) {
              const current = typeof error.extensions.applicationId === "string" ? error.extensions.applicationId : null;
              setFailure(
                <>
                  그 사이 신청이 바뀌었어요. <br />
                  {current ? <Link to={`/events/${eventId}/participants/${current}/edit`}>지금 신청을 다시 열어</Link> : "지금 신청을 다시 열어"} 고쳐 주세요.
                </>,
              );
              return;
            }
            if (isApiError(error, "APPLICATION_ALREADY_EXISTS")) {
              if (phoneId) setFieldErrors(new Map([[phoneId, "같은 이름과 전화번호의 참가자가 있어요."]]));
              setFailure("같은 이름과 전화번호의 참가자가 있어요.");
              return;
            }
            if (isApiError(error, "APPLICATION_VALIDATION_FAILED", "VALIDATION_FAILED")) {
              draft.refuseRange();
              draft.setShowAll(true);
              setFailure("입력 내용을 확인해 주세요.");
              return;
            }
            if (isApiError(error, "INVALID_STATE_TRANSITION")) {
              setFailure(sentenceLines("취소한 신청이에요. 참가 현황의 \"취소 이력\"에서 되돌린 뒤 고쳐 주세요."));
              return;
            }
            if (isApiError(error, "EVENT_ARCHIVED")) {
              setFailure("보관한 행사라 신청을 고칠 수 없어요.");
              return;
            }
            if (isApiError(error, "FORBIDDEN")) {
              setFailure("신청을 고칠 권한이 없어요.");
              return;
            }
            setFailure(sentenceLines("저장하지 못했어요. 잠시 후 다시 시도해 주세요."));
          },
        });
      }}
    />
  );
}
