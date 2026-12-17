import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { BackLink } from "./BackLink";
import { addParticipant, type AnswerItem, type ParticipantAdded } from "../api/applications";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import { getForm, listForms, type FormField } from "../api/forms";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { BirthDateField } from "./apply/BirthDateField";
import { birthDateProblem } from "./apply/signInRules";
import { Button } from "./Button";
import { EventScreen } from "./EventScreen";
import { OperatorAnswerForm } from "./OperatorAnswerForm";
import { addBlocked, hasConsent, operatorFields, useEffectivePermissions } from "./operatorAnswers";
import { OperatorShell } from "./OperatorShell";
import { useEntryAddress } from "./useEntryAddress";
import "./EventHome.css";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";

/**
 * 참가자 직접 추가 (DEC-088 §3, A12 #462): an operator adds a person who did not apply, also after
 * applications close and at the 현장 desk. With a birth date (optional, DEC-121 §8) the person signs
 * in at the event address with name, phone and that date; it is stored as a hash and never shown.
 */
export function EventParticipantAdd() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <Add event={event} spaceName={spaceName} />}
    </EventScreen>
  );
}

function Add({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const listPath = `/events/${eventId}/participants`;
  const forms = useQuery({
    queryKey: queryKeys.forms(eventId, 0),
    queryFn: () => listForms(eventId, { page: 0, size: 20 }),
  });
  // The open form if there is one, else the first; an event normally has one form.
  const formId = (forms.data?.items.find((item) => item.acceptingApplications) ?? forms.data?.items[0])?.formId ?? "";
  const form = useQuery({
    queryKey: queryKeys.form(eventId, formId),
    queryFn: () => getForm(eventId, formId),
    enabled: formId.length > 0,
  });
  const { effective, pending } = useEffectivePermissions(eventId);
  const [added, setAdded] = useState<{ result: ParticipantAdded; name: string; signIn: boolean } | null>(null);
  const [round, setRound] = useState(0);

  let body: ReactNode = <p>불러오는 중이에요.</p>;
  if (forms.isError || form.isError) {
    body = (
      <>
        <p role="alert">불러오지 못했어요.</p>
        <RetryButton onClick={() => (forms.isError ? reloadQuery(forms) : reloadQuery(form))}>
          다시 시도
        </RetryButton>
      </>
    );
  } else if (forms.isSuccess && !formId) {
    body = (
      <p role="alert">
        신청서가 아직 없어요. <br />
        <Link to={`/events/${eventId}/participants/setup`}>참가 신청 준비</Link>에서 먼저 만들어 주세요.
      </p>
    );
  } else if (!pending && addBlocked(event, effective)) {
    body = <p role="alert">{sentenceLines(addBlocked(event, effective) ?? "")}</p>;
  } else if (added) {
    body = (
      <Added
        eventId={eventId}
        added={added}
        onNext={() => {
          setAdded(null);
          setRound((value) => value + 1);
        }}
      />
    );
  } else if (form.data && !pending) {
    body = <AddForm key={round} eventId={eventId} formId={formId} formFields={form.data.fields} onAdded={(result, name, signIn) => setAdded({ result, name, signIn })} />;
  }

  return (
    <OperatorShell
      title="참가자 직접 추가"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${eventId}`}
      framed
      leading={
        <BackLink to={listPath} label="참가 현황" />
      }
    >
      <div className="event-home">{body}</div>
    </OperatorShell>
  );
}

function AddForm({
  eventId,
  formId,
  formFields,
  onAdded,
}: {
  eventId: string;
  formId: string;
  formFields: FormField[];
  onAdded: (result: ParticipantAdded, name: string, signIn: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [birthDate, setBirthDate] = useState("");
  const [birthTried, setBirthTried] = useState(false);
  const birthError = birthDate.length > 0 ? birthDateProblem(birthDate) : null;
  const fields = useMemo(() => operatorFields(formFields), [formFields]);
  const nameId = fields.find((field) => field.systemKey === "NAME")?.fieldId;
  const phoneId = fields.find((field) => field.systemKey === "PHONE")?.fieldId;
  const [failure, setFailure] = useState<ReactNode>(null);
  const [fieldErrors, setFieldErrors] = useState<Map<string, string>>(new Map());
  const save = useMutation({
    mutationFn: (answers: AnswerItem[]) => addParticipant(eventId, { formId, answers, birthDate: birthDate || undefined }),
  });

  return (
    <OperatorAnswerForm
      fields={fields}
      initial={{}}
      // One line, as O04-A01 (#497, #483 제안 16). (필수) on 이름·전화 says the rest may stay empty, and the
      // consent line and the optional birth date (DEC-121 §8) sit under the questions.
      lead={<p>신청하지 않은 사람을 명단에 직접 추가해요.</p>}
      after={
        <>
          {hasConsent(formFields) ? <p>{sentenceLines("동의 질문은 비워 두어요. 참가자가 내 정보에서 신청을 고칠 때 직접 답해요.")}</p> : null}
          <BirthDateField
            id="add-birth-date"
            label="생년월일 (본인이 들어올 때)"
            required={false}
            value={birthDate}
            error={birthTried ? birthError : null}
            onChange={setBirthDate}
          />
        </>
      }
      submitLabel="참가자 추가"
      pending={save.isPending}
      failure={failure}
      fieldErrors={fieldErrors}
      cancel={
        <Link className="scene-button scene-button--secondary scene-button--size-40" to={`/events/${eventId}/participants`}>
          그만두기
        </Link>
      }
      onSubmit={(answers, draft) => {
        setFailure(null);
        setFieldErrors(new Map());
        setBirthTried(true);
        if (birthError) {
          document.getElementById("add-birth-date")?.focus();
          return;
        }
        const nameItem = answers.find((item) => item.fieldId === nameId);
        const name = nameItem && "text" in nameItem ? nameItem.text.trim() : "";
        save.mutate(answers, {
          onSuccess: (result) => {
            void queryClient.invalidateQueries({ queryKey: ["events", eventId] });
            onAdded(result, name, birthDate.length > 0);
          },
          onError: (error) => {
            if (isApiError(error, "APPLICATION_ALREADY_EXISTS")) {
              const existing = typeof error.extensions.applicationId === "string" ? error.extensions.applicationId : null;
              const withdrawn = error.extensions.status === "WITHDRAWN";
              if (phoneId) setFieldErrors(new Map([[phoneId, "같은 이름과 전화번호의 참가자가 있어요."]]));
              setFailure(
                <>
                  {sentenceLines(
                    withdrawn
                      ? "이 사람의 신청은 취소했어요. 참가 현황의 \"취소 이력\"에서 되돌린 뒤 신청을 고쳐 주세요."
                      : "같은 이름과 전화번호로 이미 신청한 사람이 있어요. 새로 넣지 않고 그 신청을 고쳐 주세요.",
                  )}{" "}
                  {existing ? <Link to={`/events/${eventId}/participants/${existing}`}>그 신청 열기</Link> : null}
                </>,
              );
              return;
            }
            if (isApiError(error, "APPLICATION_VALIDATION_FAILED", "VALIDATION_FAILED")) {
              draft.refuseRange();
              draft.setShowAll(true);
              setFailure("입력 내용을 확인해 주세요.");
              return;
            }
            if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) {
              setFailure("끝났거나 보관한 행사에는 참가자를 추가할 수 없어요.");
              return;
            }
            if (isApiError(error, "FORBIDDEN")) {
              setFailure("참가자를 추가할 권한이 없어요.");
              return;
            }
            setFailure(sentenceLines("저장하지 못했어요. 잠시 후 다시 시도해 주세요."));
          },
        });
      }}
    />
  );
}

function Added({
  eventId,
  added,
  onNext,
}: {
  eventId: string;
  added: { result: ParticipantAdded; name: string; signIn: boolean };
  onNext: () => void;
}) {
  const { address } = useEntryAddress(eventId);
  const where = address ? `참가 주소(${address})` : "참가 주소";
  return (
    <section className="operator-answers__pin" aria-labelledby="added-title">
      <h2 id="added-title">{added.name || "참가자"}님을 추가했어요</h2>
      <p>
        {added.signIn
          ? `${where}에서 이름·전화번호·생년월일로 들어와요.`
          : sentenceLines("생년월일을 넣지 않아 아직 들어올 수 없어요. 필요하면 참가 현황의 수정에서 넣어 주세요.")}
      </p>
      <div className="operator-answers__actions">
        <Link
          className="scene-button scene-button--primary scene-button--size-40"
          to={`/events/${eventId}/participants/${added.result.applicationId}`}
          state={{ edited: "added" }}
        >
          신청 보기
        </Link>
        <Button type="button" variant="secondary" size={40} onClick={onNext}>
          한 명 더 추가
        </Button>
      </div>
    </section>
  );
}
