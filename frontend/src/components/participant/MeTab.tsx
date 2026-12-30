import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router";
import type { ApplicationAnswer } from "../../api/applications";
import { isApiError } from "../../api/errors";
import type { FormField } from "../../api/forms";
import { applyAnotherPerson, logoutParticipant } from "../../api/participant";
import {
  getParticipantApplication,
  reviseParticipantApplication,
  withdrawParticipantApplication,
  type ParticipantApplication,
} from "../../api/participantApplication";
import { WITHDRAW_REASON_MAX } from "../../api/applications";
import { reloadQuery } from "../../api/queryClient";
import { queryKeys } from "../../api/queryKeys";
import { Button } from "../Button";
import { ConfirmDialog, DialogAction } from "../ConfirmDialog";
import { formatAnswer, NO_ANSWER } from "../answerDisplay";
import { AnswerInput } from "../apply/AnswerInput";
import { AnswerFields } from "../apply/AnswerFields";
import { toAnswerItems, toRawAnswers } from "../apply/answerModel";
import { screenFields } from "../apply/screenFields";
import { carryFrom } from "../apply/carryOver";
import { useAnswerDraft } from "../apply/useAnswerDraft";
import { formatPublishedAt } from "../eventFormat";
import { EachMember, ForMember } from "./family";
import { useMemberId, withMember } from "./familyContext";
import { EmptyNote, HomeCard } from "./HomeCard";
import { useParticipantFeed } from "./participantFeed";
import { participantPath } from "./participantTabs";
import { useSessionGuard } from "./sessionGuard";
import { participantCardQuery } from "./updateTargets";
import { forgetPushOnThisPhone } from "../../pwa/participantPush";
import { useOwnCheck } from "./checkQuery";
import { RetryButton } from "../RetryButton";
import { clearOfflineSnapshot } from "./offlineSnapshot";
import type { LeaveKind } from "./leaveKind";
import { sentenceLines } from "../sentenceLines";

type MeNotice = { saved?: boolean; closed?: boolean };

/**
 * 내 정보 tab (#427, DEC-078 §4·§6): the answers as submitted, "수정하기" and "신청 취소" while edits are
 * open (`/participate/{eventId}/me/edit`; the withdraw also needs no arrival check-in, #817), the
 * six-digit number and logout. The application reloads when `updates.application` changes, which a
 * save here also causes.
 */
export function MeTab({ onLeave }: { onLeave: (kind: LeaveKind) => void }) {
  const { eventId } = useParticipantFeed();
  return (
    <Routes>
      <Route index element={<MyInfo onLeave={onLeave} />} />
      <Route path="edit" element={<EditRoute />} />
      <Route path="*" element={<Navigate to={participantPath(eventId, "me")} replace />} />
    </Routes>
  );
}

/** `?for=`: 수정하기 of a family member's application (DEC-130 §5). */
function EditRoute() {
  const [search] = useSearchParams();
  return (
    <ForMember memberId={search.get("for")}>
      <EditApplication />
    </ForMember>
  );
}

/** The application read of the member in context (the signed-in person outside a family). */
function useApplicationKey(eventId: string) {
  return withMember(queryKeys.participantApplication(eventId), useMemberId());
}

function useApplicationQuery(eventId: string) {
  const memberId = useMemberId();
  const query = useQuery({
    queryKey: withMember(queryKeys.participantApplication(eventId), memberId),
    queryFn: ({ signal }) => getParticipantApplication(signal, memberId),
    ...participantCardQuery,
    // Closing edits raises no `updates` value (only a new revision does), so opening the tab reads again.
    refetchOnMount: "always",
  });
  useSessionGuard(query.error);
  return query;
}

function MyInfo({ onLeave }: { onLeave: (kind: LeaveKind) => void }) {
  const notice = (useLocation().state ?? {}) as MeNotice;
  return (
    <div className="participant-tab">
      {/* fe-handoff §5: a user's own screen does not call them by name (#495). */}
      <h1 className="participant-tab__title">내 정보</h1>
      {notice.saved ? (
        <p className="participant-tab__done" role="status">
          신청을 수정했어요.
        </p>
      ) : null}
      {notice.closed ? (
        <p className="participant-gate__error" role="alert">
          지금은 신청을 수정할 수 없어서 저장하지 못했어요.
        </p>
      ) : null}
      <EachMember>
        <MyApplication onWithdrawn={() => onLeave("withdrawn")} onSessionLost={() => onLeave("lost")} />
      </EachMember>
      <Logout onLeave={() => onLeave("logout")}>
        <ApplyAnother />
      </Logout>
    </div>
  );
}

function MyApplication({ onWithdrawn, onSessionLost }: { onWithdrawn: () => void; onSessionLost: () => void }) {
  const { eventId } = useParticipantFeed();
  const memberId = useMemberId();
  const query = useApplicationQuery(eventId);
  const data = query.data;
  const changing = useOwnCheck(eventId).data?.state === "CHANGING";
  const edit = participantPath(eventId, "me", "edit") + (memberId ? `?for=${encodeURIComponent(memberId)}` : "");

  if (!data) {
    if (query.isPending) {
      return (
        <HomeCard title="내 신청">
          <EmptyNote>불러오는 중이에요.</EmptyNote>
        </HomeCard>
      );
    }
    if (isApiError(query.error, "RESOURCE_NOT_FOUND")) {
      return (
        <HomeCard title="내 신청">
          <EmptyNote>{sentenceLines("신청이 없어요. 신청을 취소했다면 운영진에게 문의해 주세요.")}</EmptyNote>
        </HomeCard>
      );
    }
    return (
      <HomeCard title="내 신청">
        <EmptyNote>신청을 불러오지 못했어요.</EmptyNote>
        <RetryButton loading={query.isFetching} onClick={() => reloadQuery(query)}>
          다시 시도
        </RetryButton>
      </HomeCard>
    );
  }

  const submitted = data.submittedAt ? formatPublishedAt(data.submittedAt) : "";
  return (
    <HomeCard
      title="내 신청"
      failed={query.isError}
      action={
        data.acceptingEdits && !changing ? (
          <Link className="participant-card__link" to={edit}>
            수정하기
          </Link>
        ) : null
      }
    >
      {/* DEC-180: after 변경 있음 the two ways to change stand side by side over the answers. */}
      {changing && data.acceptingEdits && !data.checkedIn ? (
        <div className="participant-check__buttons">
          <Link className="scene-button scene-button--primary scene-button--size-48" to={edit}>
            신청 수정하기
          </Link>
          <WithdrawOwn eventId={eventId} onWithdrawn={onWithdrawn} onSessionLost={onSessionLost} beside />
        </div>
      ) : null}
      <AnswerList application={data} />
      {submitted ? <p className="participant-card__meta">{submitted} 기준</p> : null}
      {data.acceptingEdits ? null : (
        <p className="participant-card__meta">{sentenceLines("지금은 신청을 고치거나 취소할 수 없어요. 운영진에게 문의해 주세요.")}</p>
      )}
      {data.acceptingEdits && data.checkedIn ? (
        <p className="participant-card__meta">체크인을 마친 뒤에는 운영진에게 신청 취소를 요청해 주세요.</p>
      ) : null}
      {data.acceptingEdits && !data.checkedIn && !changing ? (
        <WithdrawOwn eventId={eventId} onWithdrawn={onWithdrawn} onSessionLost={onSessionLost} />
      ) : null}
    </HomeCard>
  );
}

/**
 * 신청 취소 (#817, DEC-084 Follow-up 2026-12-08): one confirm with an optional reason the operators
 * read. On success the server ended every session, so the screen goes to sign-in. A guardian who
 * withdraws another child of the family (DEC-130 §5) stays: that child leaves the family. A refusal
 * (edits closed meanwhile, checked in meanwhile) updates the card and says to ask the organizers.
 */
function WithdrawOwn({
  eventId,
  onWithdrawn,
  onSessionLost,
  beside = false,
}: {
  eventId: string;
  onWithdrawn: () => void;
  onSessionLost: () => void;
  /** Beside 신청 수정하기, as large as it (DEC-180). */
  beside?: boolean;
}) {
  const queryClient = useQueryClient();
  const memberId = useMemberId();
  const appKey = useApplicationKey(eventId);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const reasonLength = [...reason.trim()].length;
  const withdraw = useMutation({
    mutationFn: () => withdrawParticipantApplication({ reason }, memberId),
    onSuccess: () => {
      if (!memberId) {
        onWithdrawn();
        return;
      }
      setAsking(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.participantHome(eventId) });
      void queryClient.invalidateQueries({ queryKey: appKey });
    },
    onError: (error) => {
      if (isApiError(error, "AUTHENTICATION_REQUIRED")) {
        onSessionLost();
        return;
      }
      if (isApiError(error, "EDITS_CLOSED")) {
        setAsking(false);
        queryClient.setQueryData<ParticipantApplication>(appKey, (current) => (current ? { ...current, acceptingEdits: false } : current));
        void queryClient.invalidateQueries({ queryKey: appKey });
        return;
      }
      if (isApiError(error, "INVALID_STATE_TRANSITION")) {
        setAsking(false);
        queryClient.setQueryData<ParticipantApplication>(appKey, (current) => (current ? { ...current, checkedIn: true } : current));
        void queryClient.invalidateQueries({ queryKey: appKey });
        return;
      }
      if (isApiError(error, "VALIDATION_FAILED")) {
        setFailure(`사유는 ${WITHDRAW_REASON_MAX}자까지 쓸 수 있어요.`);
        return;
      }
      setFailure("취소하지 못했어요. 잠시 후 다시 시도해 주세요.");
    },
  });

  return (
    <>
      <div className={beside ? "participant-check__withdraw" : "participant-tab__withdraw"}>
        <Button
          type="button"
          variant={beside ? "danger-outline" : "danger-text"}
          size={beside ? 48 : 40}
          onClick={() => {
            setFailure(null);
            setAsking(true);
          }}
        >
          신청 취소
        </Button>
      </div>
      {asking ? (
        <ConfirmDialog
          title="신청을 취소할까요?"
          touch
          onClose={() => !withdraw.isPending && setAsking(false)}
          dismiss="돌아가기"
          dismissDisabled={withdraw.isPending}
          actions={
            <DialogAction
              variant="danger"
              loading={withdraw.isPending}
              disabled={reasonLength > WITHDRAW_REASON_MAX}
              onClick={() => {
                setFailure(null);
                withdraw.mutate();
              }}
            >
              신청 취소하기
            </DialogAction>
          }
        >
          <p className="participant-gate__body">
            {sentenceLines(memberId ? "다시 오게 되면 신청서를 다시 내 주세요." : "취소하면 이 화면에서 나가요. 다시 오게 되면 신청서를 다시 내 주세요.")}
          </p>
          <div className="participant-gate__field participant-tab__withdraw-reason">
            <label className="participant-gate__label" htmlFor="me-withdraw-reason">
              사유 (선택)
            </label>
            <textarea
              id="me-withdraw-reason"
              className="participant-gate__input participant-gate__textarea"
              rows={2}
              maxLength={WITHDRAW_REASON_MAX + 20}
              value={reason}
              aria-describedby="me-withdraw-reason-meta"
              onChange={(event) => setReason(event.target.value)}
            />
            <p id="me-withdraw-reason-meta" className="participant-gate__help">
              운영진에게만 보여요. {reasonLength} / {WITHDRAW_REASON_MAX}자
            </p>
          </div>
          {failure ? (
            <p className="participant-gate__error" role="alert">
              {sentenceLines(failure)}
            </p>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function AnswerList({ application }: { application: ParticipantApplication }) {
  const values = new Map(application.answers.map((answer) => [answer.fieldId, answer.value]));
  const shown = screenFields(application.fields, toRawAnswers(application.fields, application.answers));
  return (
    <dl className="participant-answers">
      {shown.map((field) => {
        const value = values.get(field.fieldId);
        return (
          <div key={field.fieldId} className="participant-answers__row">
            <dt className="participant-answers__label">{field.label}</dt>
            <dd className="participant-answers__value">{value ? formatAnswer(asAnswer(field, value)) : NO_ANSWER}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function asAnswer(field: FormField, value: Record<string, unknown>): ApplicationAnswer {
  return {
    fieldId: field.fieldId,
    kind: field.kind,
    systemKey: field.systemKey,
    label: field.label,
    position: field.position,
    answerType: field.answerType,
    hidden: false,
    config: field.config,
    value,
    contact: false,
    withheld: false,
  };
}

/**
 * The edit form. It starts from the revision read when it opened and keeps it while the person types,
 * even if a poll reloads the application; a conflict on save reloads and starts again from the newer one.
 */
function EditApplication() {
  const { eventId } = useParticipantFeed();
  const query = useApplicationQuery(eventId);
  const [base, setBase] = useState<ParticipantApplication | null>(query.data ?? null);
  const [conflict, setConflict] = useState(false);
  if (base === null && query.data) setBase(query.data);
  const start = base ?? query.data ?? null;
  const back = participantPath(eventId, "me");

  if (!start) {
    if (query.isPending) return <EmptyNote>불러오는 중이에요.</EmptyNote>;
    return <Navigate to={back} replace />;
  }
  if (!start.acceptingEdits) return <Navigate to={back} replace state={{ closed: true } satisfies MeNotice} />;
  return (
    <EditForm
      key={`${start.applicationId}-${start.revision}`}
      eventId={eventId}
      application={start}
      conflict={conflict}
      onConflict={(next) => {
        setConflict(true);
        setBase(next);
      }}
    />
  );
}

function EditForm({
  eventId,
  application,
  conflict,
  onConflict,
}: {
  eventId: string;
  application: ParticipantApplication;
  conflict: boolean;
  onConflict: (next: ParticipantApplication) => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fields = application.fields;
  const draft = useAnswerDraft(fields, toRawAnswers(fields, application.answers));
  const [failure, setFailure] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Map<string, string>>(new Map());
  const back = participantPath(eventId, "me");
  const memberId = useMemberId();
  const appKey = useApplicationKey(eventId);

  const save = useMutation({
    mutationFn: () =>
      reviseParticipantApplication({ expectedRevision: application.revision, answers: toAnswerItems(fields, draft.values) }, memberId),
    onSuccess: (saved) => {
      queryClient.setQueryData(appKey, saved);
      // A new name shows in the greeting and the 내 조 card.
      void queryClient.invalidateQueries({ queryKey: queryKeys.participantMe(eventId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.participantHome(eventId) });
      // 숙박 여부 changes what the 숙소 card and screen say (`notLodging`); that read is otherwise reloaded only by `updates.rooms` (#718).
      void queryClient.invalidateQueries({ queryKey: queryKeys.participantRooms(eventId) });
      navigate(back, { state: { saved: true } satisfies MeNotice });
    },
    onError: async (error) => {
      setFieldErrors(new Map());
      if (isApiError(error, "EDITS_CLOSED")) {
        queryClient.setQueryData<ParticipantApplication>(appKey, (current) => (current ? { ...current, acceptingEdits: false } : current));
        void queryClient.invalidateQueries({ queryKey: appKey });
        navigate(back, { replace: true, state: { closed: true } satisfies MeNotice });
        return;
      }
      if (isApiError(error, "CONCURRENT_MODIFICATION")) {
        try {
          const next = await queryClient.fetchQuery({ queryKey: appKey, queryFn: ({ signal }) => getParticipantApplication(signal, memberId) });
          onConflict(next);
        } catch {
          setFailure("다른 곳에서 신청이 바뀌었어요. 화면을 새로 고친 뒤 다시 수정해 주세요.");
        }
        return;
      }
      if (isApiError(error, "APPLICATION_VALIDATION_FAILED", "VALIDATION_FAILED")) {
        const known = new Map(
          (error.errors ?? []).filter((item) => fields.some((field) => field.fieldId === item.field)).map((item) => [item.field, "입력 내용을 확인해 주세요."]),
        );
        setFieldErrors(known);
        draft.refuseRange();
        draft.setShowAll(true);
        setFailure("입력 내용을 확인해 주세요.");
        return;
      }
      if (isApiError(error, "RESOURCE_NOT_FOUND")) {
        setFailure("신청이 없어서 저장하지 못했어요. 운영진에게 문의해 주세요.");
        return;
      }
      if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) {
        setFailure("행사가 끝나서 신청을 수정할 수 없어요.");
        return;
      }
      setFailure("저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
    },
  });

  return (
    <div className="participant-tab">
      <h1 className="participant-tab__title">신청 수정하기</h1>
      {conflict ? (
        <p className="participant-gate__error" role="alert">
          {sentenceLines("다른 곳에서 신청이 바뀌었어요. 바뀐 내용을 불러왔으니 확인하고 다시 수정해 주세요.")}
        </p>
      ) : (
        <p className="participant-gate__body">{sentenceLines("수정할 답을 바꾸고 저장해 주세요.")}</p>
      )}
      <form
        className="participant-gate__form participant-tab__form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (save.isPending) return;
          setFailure(null);
          if (draft.firstProblem) {
            draft.setShowAll(true);
            document.getElementById(`field-${draft.firstProblem.fieldId}`)?.focus();
            return;
          }
          save.mutate();
        }}
      >
        <div className="participant-gate__fields">
          <AnswerFields
            fields={draft.shown}
            draft={draft}
            render={(field) =>
              field.systemKey === "PHONE" ? (
                <PhoneLocked key={field.fieldId} field={field} value={draft.values[field.fieldId]?.text ?? ""} />
              ) : (
                <AnswerInput
                  key={field.fieldId}
                  {...draft.inputProps(field)}
                  markOptional
                  error={draft.inputProps(field).error ?? fieldErrors.get(field.fieldId) ?? null}
                />
              )
            }
          />
        </div>
        {draft.showAll && draft.firstProblem ? (
          <p className="participant-gate__error">답하지 않았거나 확인이 필요한 질문이 있어요.</p>
        ) : null}
        {failure ? (
          <p className="participant-gate__error" role="alert">
            {sentenceLines(failure)}
          </p>
        ) : null}
        <div className="participant-gate__actions">
          <Button type="submit" variant="primary" size={40} block loading={save.isPending}>
            저장하기
          </Button>
          <Link className="scene-button scene-button--secondary scene-button--size-40" to={back}>
            그만두기
          </Link>
        </div>
      </form>
    </div>
  );
}

/** The phone is who the person is (DEC-078 §1), so it is shown but cannot be changed here. */
function PhoneLocked({ field, value }: { field: FormField; value: string }) {
  const id = `field-${field.fieldId}`;
  return (
    <div className="participant-gate__field">
      <label className="participant-gate__label" htmlFor={id}>
        {field.label}
      </label>
      <input id={id} className="participant-gate__input" value={value} readOnly aria-describedby={`${id}-locked`} />
      <p id={`${id}-locked`} className="participant-gate__help">
        {sentenceLines("전화번호는 수정할 수 없어요. 바꿔야 하면 운영진에게 문의해 주세요.")}
      </p>
    </div>
  );
}

/**
 * DEC-130 §7: "한 명 더 신청하기" while the form takes applications (`home.applyFormId`). The phone and
 * the guardian answers go along (#1298); Kakao keeps the same account.
 */
function ApplyAnother() {
  const { eventId, home } = useParticipantFeed();
  const navigate = useNavigate();
  const application = useApplicationQuery(eventId);
  const another = useMutation({
    mutationFn: applyAnotherPerson,
    onSuccess: ({ formId, kakao }) => {
      const data = application.data;
      const carried = data ? carryFrom(data.fields, toRawAnswers(data.fields, data.answers)) : [];
      void navigate(`/apply/${eventId}/${formId}${kakao ? "?kakao=1" : ""}`, {
        state: carried.length > 0 ? { again: { carried } } : null,
      });
    },
  });
  if (!home?.applyFormId) return null;
  return (
    <>
      {another.isError ? (
        <p className="participant-gate__error">
          {sentenceLines(isApiError(another.error, "FORM_CLOSED") ? "지금은 신청을 받지 않아요." : "잠시 후 다시 시도해 주세요.")}
        </p>
      ) : null}
      <Button type="button" variant="secondary" size={40} loading={another.isPending} onClick={() => another.mutate()}>
        한 명 더 신청하기
      </Button>
    </>
  );
}

function Logout({ onLeave, children }: { onLeave: () => void; children?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const logout = useMutation({
    mutationFn: logoutParticipant,
    onSuccess: onLeave,
    // Without a connection the session stays on the server, but the offline copy leaves the phone now (B6 #549).
    onError: () => {
      clearOfflineSnapshot();
      forgetPushOnThisPhone();
      setFailed(true);
    },
  });
  return (
    <div className="participant-tab__logout">
      {children}
      {failed ? <p className="participant-gate__error">{sentenceLines("나가지 못했어요. 잠시 후 다시 시도해 주세요.")}</p> : null}
      <Button
        type="button"
        variant="secondary"
        size={40}
        loading={logout.isPending}
        onClick={() => {
          setFailed(false);
          logout.mutate();
        }}
      >
        로그아웃
      </Button>
    </div>
  );
}
