import type { ParticipantSeat } from "../api/capacity";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { getPublicForm, submitApplication, type PublicFormEvent, type SubmittedApplication } from "../api/applications";
import { entryAddress } from "../api/entry";
import { isApiError } from "../api/errors";
import { applyAnotherPerson } from "../api/participant";
import type { FormField } from "../api/forms";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { Button } from "./Button";
import { CopyButton } from "./CopyButton";
import { CompletionNotice } from "./CompletionNotice";
import { ParticipantFrame } from "./ParticipantFrame";
import { AnswerFields } from "./apply/AnswerFields";
import { consentNotes } from "./apply/consentNotes";
import { ApplyCard, ApplyFrame } from "./apply/ApplyFrame";
import { applySections, SECTION_TITLES } from "./apply/applySections";
import { BirthDateField } from "./apply/BirthDateField";
import { birthDateProblem, lockWait } from "./apply/signInRules";
import { KakaoButton } from "./KakaoButton";
import { toAnswerItems } from "./apply/answerModel";
import { useAnswerDraft } from "./apply/useAnswerDraft";
import { carryFrom, carryInto, type CarriedAnswer } from "./apply/carryOver";
import { forgetAnswers, loadAnswers, saveAnswers } from "./apply/savedAnswers";
import { RetryButton } from "./RetryButton";
import { formatPeriodTime, zoneOfOffset } from "./registrationPeriod";
import { DEFAULT_TIME_ZONE } from "./eventTimeZone";
import { sentenceLines } from "./sentenceLines";

export function PublicApply() {
  const { eventId = "", formId = "" } = useParams();
  const form = useQuery({
    queryKey: queryKeys.publicForm(eventId, formId),
    queryFn: ({ signal }) => getPublicForm(eventId, formId, signal),
    enabled: eventId.length > 0 && formId.length > 0,
  });
  const [submitted, setSubmitted] = useState<SubmittedApplication | null>(null);
  const routeState = useLocation().state as { entryCode?: string; again?: Again } | null;
  // Came through the short address (#555): show that one after submit, not the long one. The trip to
  // Kakao drops the page state, so the code also waits in this tab's session storage.
  const entryCode = rememberedEntry(eventId, routeState?.entryCode ?? null);
  // DEC-130 "한 명 더 신청하기": the next person with the same family answers filled in (#1298).
  const [again, setAgain] = useState<Again | null>(routeState?.again ?? null);
  const [round, setRound] = useState(0);
  const [lastCarried, setLastCarried] = useState<CarriedAnswer[]>([]);
  // DEC-121 §2: back from Kakao the server sends `?kakao=1`; otherwise the person picks first.
  const [search] = useSearchParams();
  const [mode, setMode] = useState<ApplyMode>(search.get("kakao") === "1" ? "kakao" : again ? "birth" : "choose");

  if (form.isPending) {
    return (
      <ParticipantFrame title="참가 신청">
        <p className="participant-gate__body">불러오는 중이에요.</p>
      </ParticipantFrame>
    );
  }
  if (form.isError) {
    return (
      <ParticipantFrame title={formTitle(form.error)}>
        <p className="participant-gate__body">{formBody(form.error)}</p>
        {isClosed(form.error) || isMissing(form.error) ? null : (
          <RetryButton onClick={() => reloadQuery(form)}>
            다시 시도
          </RetryButton>
        )}
      </ParticipantFrame>
    );
  }
  if (submitted) {
    return (
      <ApplyDone
        eventId={eventId}
        entryCode={entryCode}
        submitted={submitted}
        kakao={mode === "kakao"}
        onAnother={() => {
          setAgain({ carried: lastCarried });
          setSubmitted(null);
          setRound((value) => value + 1);
        }}
      />
    );
  }
  if (mode === "choose") {
    return (
      <ApplyStart
        eventId={eventId}
        formId={formId}
        event={form.data.event}
        notice={form.data.startNotice}
        full={form.data.admission === "WAIT"}
        onWithoutKakao={() => setMode("birth")}
      />
    );
  }
  const fields = [...form.data.fields].sort((left, right) => left.position - right.position);
  return (
    <ApplyForm
      key={round}
      eventId={eventId}
      formId={formId}
      event={form.data.event}
      notice={form.data.startNotice}
      full={form.data.admission === "WAIT"}
      fields={fields}
      retentionMonths={form.data.retentionMonths}
      kakao={mode === "kakao"}
      carried={again?.carried ?? []}
      onSubmitted={(result, carried) => {
        setLastCarried(carried);
        setSubmitted(result);
      }}
    />
  );
}

type ApplyMode = "choose" | "kakao" | "birth";

/** The family answers the next person is applied for with (DEC-130, #1298). */
export type Again = { carried: CarriedAnswer[] };

/**
 * Kakao first (DEC-121 §2): one Kakao button, then small "카카오 없이 신청하기" and the link for people
 * who already applied. The server sends someone who already applied with this Kakao to their home.
 */
function ApplyStart({
  eventId,
  formId,
  event,
  notice,
  full,
  onWithoutKakao,
}: {
  eventId: string;
  formId: string;
  event: PublicFormEvent | null;
  notice: string | null;
  full: boolean;
  onWithoutKakao: () => void;
}) {
  return (
    <ApplyFrame event={event} notice={notice} full={full} poster>
      <ApplyCard>
        <div className="apply-start">
          <KakaoButton eventId={eventId} label="카카오로 신청하기" mockTarget={`/apply/${eventId}/${formId}?kakao=1`} />
          <button type="button" className="participant-gate__quiet" onClick={onWithoutKakao}>
            카카오 없이 신청하기
          </button>
          <p className="participant-gate__body apply-start__entered">
            이미 신청했다면{" "}
            <Link className="participant-gate__link" to={`/participate/${eventId}`}>
              들어가기
            </Link>
          </p>
        </div>
      </ApplyCard>
    </ApplyFrame>
  );
}

function rememberedEntry(eventId: string, fromState: string | null): string | null {
  const key = `scene.entry.${eventId}`;
  try {
    if (fromState) {
      window.sessionStorage.setItem(key, fromState);
      return fromState;
    }
    return window.sessionStorage.getItem(key);
  } catch {
    return fromState;
  }
}

function ApplyForm({
  eventId,
  formId,
  event,
  notice,
  full,
  fields,
  retentionMonths,
  kakao,
  carried,
  onSubmitted,
}: {
  eventId: string;
  formId: string;
  event: PublicFormEvent | null;
  notice: string | null;
  full: boolean;
  fields: FormField[];
  /** 보관 기간 (#1395), told under each consent. */
  retentionMonths: number;
  kakao: boolean;
  /** The family answers of the person applied for just before, filled in for the next one. */
  carried: CarriedAnswer[];
  onSubmitted: (submitted: SubmittedApplication, carried: CarriedAnswer[]) => void;
}) {
  // The next person of a family starts from the carried answers; otherwise from what was being
  // typed here before the window closed (#1420).
  const [initial] = useState(() =>
    carried.length > 0 ? carryInto(fields, carried) : (loadAnswers(eventId, formId, fields) ?? {}),
  );
  const draft = useAnswerDraft(fields, initial);
  const { values, shown, firstProblem, showAll, setShowAll } = draft;
  useEffect(() => saveAnswers(eventId, formId, fields, values), [eventId, formId, fields, values]);
  // A parent applying for a child (아이 이름) enters the child's birth date: it is the child's way back in (#1440).
  const forChild = shown.some((field) => field.kind === "SYSTEM" && field.label === "아이 이름");
  const birthLabel = forChild ? "아이 생년월일" : "생년월일";
  // The questions this person answers, as worded for them (a 교사 reads 이름, not 아이 이름).
  const notes = useMemo(() => consentNotes(shown, retentionMonths, kakao ? [] : [birthLabel]),
    [shown, retentionMonths, kakao, birthLabel],
  );
  const [failure, setFailure] = useState<string | null>(null);
  // The Kakao check (60 minutes) ran out: the answers stay, the button goes back to Kakao.
  const [kakaoAgain, setKakaoAgain] = useState(false);
  const [birthDate, setBirthDate] = useState("");
  const submit = useMutation({
    mutationFn: () =>
      submitApplication(eventId, formId, toAnswerItems(fields, values), kakao ? { kakao: true } : { birthDate }),
    onSuccess: (result) => {
      forgetAnswers(eventId, formId);
      setFailure(null);
      onSubmitted(result, carryFrom(fields, values));
    },
    onError: (error) => {
      if (kakao && isApiError(error, "AUTHENTICATION_REQUIRED")) {
        setKakaoAgain(true);
        setFailure("카카오 확인 시간이 지났어요. 카카오로 다시 확인해 주세요.");
        return;
      }
      setFailure(submitFailure(error, kakao));
      if (isApiError(error, "APPLICATION_VALIDATION_FAILED")) draft.refuseRange();
    },
  });
  const birthError = kakao ? null : birthDateProblem(birthDate);

  return (
    <ApplyFrame event={event} notice={notice} full={full}>
      <form
        className="participant-gate__form"
        noValidate
        onSubmit={(submitEvent) => {
          submitEvent.preventDefault();
          if (submit.isPending) return;
          if (firstProblem) {
            setShowAll(true);
            document.getElementById(`field-${firstProblem.fieldId}`)?.focus();
            return;
          }
          if (birthError) {
            setShowAll(true);
            document.getElementById("apply-birth-date")?.focus();
            return;
          }
          submit.mutate();
        }}
      >
        {applySections(shown, !kakao).map((section, index) => (
          <ApplyCard key={section.key} number={index + 1} title={SECTION_TITLES[section.key]}>
            {/* 생년월일 is asked before the consent that names it (#1395). */}
            {section.key === "CONFIRM" && !kakao ? (
              <BirthDateField
                id="apply-birth-date"
                label={birthLabel}
                placeholder={forChild ? "예: 20200315" : undefined}
                required={false}
                value={birthDate}
                error={showAll || birthDate.length === 8 ? birthError : null}
                onChange={setBirthDate}
              />
            ) : null}
            {section.fields.length > 0 ? (
              <div className="participant-gate__fields">
                <AnswerFields fields={section.fields} draft={draft} consentNotes={notes} />
              </div>
            ) : null}
          </ApplyCard>
        ))}
        <div className="apply__submit">
          {showAll && (firstProblem || birthError) ? (
            <p className="participant-gate__error">답하지 않았거나 확인이 필요한 질문이 있어요.</p>
          ) : null}
          {failure ? <p className="participant-gate__error">{sentenceLines(failure)}</p> : null}
          {kakaoAgain ? (
            <KakaoButton eventId={eventId} label="카카오로 다시 확인하기" mockTarget={`/apply/${eventId}/${formId}?kakao=1`} />
          ) : (
            <Button type="submit" variant="primary" size={40} block loading={submit.isPending}>
              {full ? "대기 신청하기" : "신청하기"}
            </Button>
          )}
        </div>
      </form>
    </ApplyFrame>
  );
}

/**
 * After submit the person is already signed in: the response set the participant session cookie
 * (DEC-078). Next time they come back through the event's address with Kakao, or with name, phone
 * and birth date when they applied without Kakao (DEC-121).
 */
function ApplyDone({
  eventId,
  entryCode,
  submitted,
  kakao,
  onAnother,
}: {
  eventId: string;
  entryCode: string | null;
  submitted: SubmittedApplication;
  kakao: boolean;
  onAnother: () => void;
}) {
  const address = entryCode ? entryAddress(entryCode) : `${window.location.origin}/participate/${eventId}`;
  // DEC-130: a Kakao applicant needs a fresh ticket for the same account; the session the submit
  // opened asks for it. Without Kakao the next person brings their own birth date.
  const another = useMutation({
    mutationFn: async () => {
      if (kakao) await applyAnotherPerson();
    },
    onSuccess: onAnother,
  });
  return (
    <ParticipantFrame title={doneTitle(submitted)}>
      {submitted.seat ? <p className="apply-done__seat">{waitingLine(submitted.seat)}</p> : null}
      <CompletionNotice text={submitted.completionNotice} />
      <p className="participant-gate__body">
        {kakao ? "다음에는 아래 주소에서 카카오로 들어와요." : "다음에는 아래 주소에서 이름, 전화번호, 생년월일로 들어와요."}
      </p>
      <div className="participant-gate__address">
        <input className="participant-gate__input" readOnly aria-label="참가 주소" value={address} />
        <CopyButton label="복사" aria-label="참가 주소 복사" copy={address} />
      </div>
      <div className="participant-gate__actions">
        <Link className="scene-button scene-button--primary scene-button--size-40 scene-button--block" to={`/participate/${eventId}`}>
          내 신청 보기
        </Link>
        <Button type="button" variant="secondary" size={40} block loading={another.isPending} onClick={() => another.mutate()}>
          한 명 더 신청하기
        </Button>
      </div>
      {another.isError ? (
        <p className="participant-gate__error" role="alert">
          {isApiError(another.error, "FORM_CLOSED") ? "지금은 신청을 받지 않아요." : "잠시 후 다시 시도해 주세요."}
        </p>
      ) : null}
    </ParticipantFrame>
  );
}

function doneTitle(submitted: SubmittedApplication): string {
  if (submitted.seat && !submitted.revised) return "대기로 신청했어요";
  return submitted.restored ? "다시 신청했어요" : submitted.revised ? "신청을 수정했어요" : "신청했어요";
}

/** One line on the seat (DEC-158): the place in line, or when it is decided. */
export function waitingLine(seat: ParticipantSeat): string {
  if (seat.beforeDraw) return "신청 마감 뒤 추첨해요. 결과는 알려 드려요.";
  if (seat.method === "MANUAL" || seat.position === null) return "운영진이 확인하고 확정해요. 확정되면 알려 드려요.";
  return `대기 ${seat.position}번째예요. 자리가 나면 알려 드려요.`;
}

function isMissing(error: unknown): boolean {
  return isApiError(error, "FORM_NOT_FOUND") || isApiError(error, "RESOURCE_NOT_FOUND");
}

function isClosed(error: unknown): boolean {
  return isApiError(error, "FORM_CLOSED") || isApiError(error, "EVENT_ENDED");
}

function formTitle(error: unknown): string {
  if (isApiError(error, "FORM_CLOSED") && isApiError(error) && typeof error.extensions.opensAt === "string") return "아직 신청 전이에요";
  if (isApiError(error, "FORM_CLOSED") || isApiError(error, "EVENT_ENDED")) return "신청을 받지 않아요";
  if (isApiError(error, "FORM_NOT_FOUND") || isApiError(error, "RESOURCE_NOT_FOUND")) return "신청서를 찾을 수 없어요";
  return "불러오지 못했어요";
}

function formBody(error: unknown): string {
  if (isApiError(error, "EVENT_ENDED")) return "종료한 행사에는 신청할 수 없어요.";
  if (isApiError(error, "FORM_CLOSED")) return closedCopy(error);
  if (isApiError(error, "FORM_NOT_FOUND") || isApiError(error, "RESOURCE_NOT_FOUND")) return "주소를 다시 확인해 주세요.";
  return "잠시 후 다시 시도해 주세요.";
}

/** Before the opening time the server says when it opens (DEC-095); one line, nothing more. */
function closedCopy(error: unknown): string {
  const opensAt = isApiError(error) ? error.extensions.opensAt : undefined;
  if (typeof opensAt !== "string") return "지금은 신청을 받지 않아요.";
  // The server sends the time in the event's offset (DEC-131); read it there, tagged when not Korea.
  const zone = zoneOfOffset(opensAt);
  const when = formatPeriodTime(opensAt, zone);
  if (!when) return "지금은 신청을 받지 않아요.";
  return zone === DEFAULT_TIME_ZONE ? `${when}에 신청이 열려요.` : `${when}(현지 시각)에 신청이 열려요.`;
}

function submitFailure(error: unknown, kakao: boolean): string {
  if (isApiError(error, "EVENT_ENDED")) return "종료한 행사에는 신청할 수 없어요.";
  if (isApiError(error, "FORM_CLOSED")) return closedCopy(error);
  if (isApiError(error, "APPLICATION_VALIDATION_FAILED")) return "입력 내용을 확인해 주세요.";
  if (isApiError(error, "VALIDATION_FAILED")) return "생년월일을 다시 확인해 주세요.";
  if (isApiError(error, "APPLICATION_ALREADY_EXISTS")) {
    return kakao
      ? "이미 낸 신청이 있어요. 운영진에게 문의해 주세요."
      : "이 이름과 전화번호로 이미 신청했어요. 처음 신청할 때 넣은 생년월일과 같으면 이번 내용으로 수정해요. 카카오계정으로 신청했다면 카카오계정으로 들어가 주세요.";
  }
  if (isApiError(error, "EDITS_CLOSED")) return "이 이름과 전화번호로 이미 신청했어요. 지금은 신청을 수정할 수 없어요.";
  if (isApiError(error, "PARTICIPANT_LOGIN_LOCKED")) {
    return `여러 번 틀려서 잠시 들어올 수 없어요. ${lockWait(error.extensions.retryAfterSeconds)} 뒤에 다시 시도해 주세요.`;
  }
  if (isApiError(error, "RATE_LIMITED")) return "잠시 후 다시 시도해 주세요.";
  if (isApiError(error, "FORM_NOT_FOUND") || isApiError(error, "RESOURCE_NOT_FOUND")) return "신청서를 찾을 수 없어요.";
  return "신청하지 못했어요. 잠시 후 다시 시도해 주세요.";
}
