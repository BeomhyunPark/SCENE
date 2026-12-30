import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import { BackLink } from "./BackLink";
import { isApiError } from "../api/errors";
import type { EventDetail } from "../api/events";
import { getMyPermissions } from "../api/operators";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { getRetrospective, RETROSPECTIVE_MAX, saveRetrospective, type Retrospective } from "../api/retrospective";
import { getMe } from "../api/session";
import { Button } from "./Button";
import { ButtonLink } from "./ButtonLink";
import { EventScreen } from "./EventScreen";
import { formatSubmittedAt } from "./eventFormat";
import { OperatorShell } from "./OperatorShell";
import "./EventFlow.css";
import { RetrospectiveDraft } from "./RetrospectiveDraft";
import { RetryButton } from "./RetryButton";
import { SurveyLink } from "./SurveyLink";
import { sentenceLines } from "./sentenceLines";

type Failure = "conflict" | "state" | "forbidden" | "length" | "retry";

export function EventRetrospective() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <RetrospectiveBody event={event} spaceName={spaceName} />}
    </EventScreen>
  );
}

/**
 * One shared retrospective per event (#237). Writing needs EVENT_UPDATE and an ENDED event. A save
 * sends the version it started from; a newer version on the server is a conflict, and the draft is
 * kept until the operator chooses to load the latest text.
 */
function RetrospectiveBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const queryClient = useQueryClient();
  const eventId = event.eventId;
  const retrospective = useQuery({
    queryKey: queryKeys.retrospective(eventId),
    queryFn: ({ signal }) => getRetrospective(eventId, signal),
  });
  const me = useQuery({ queryKey: queryKeys.me, queryFn: getMe });
  const permissions = useQuery({
    queryKey: queryKeys.permissions(eventId, me.data?.userId ?? ""),
    queryFn: () => getMyPermissions(eventId, me.data!.userId),
    enabled: Boolean(me.data?.userId),
  });
  const [draft, setDraft] = useState<string | null>(null);
  // The version the draft started from (#732). A focus refetch may bring a newer text into the cache
  // while the draft still holds the old one, so saving keeps this version and gets "먼저 저장했어요".
  const [base, setBase] = useState<number | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: (input: { text: string; expectedVersion: number }) => saveRetrospective(eventId, input),
    onSuccess: (result) => {
      queryClient.setQueryData<Retrospective>(queryKeys.retrospective(eventId), result);
      setDraft(null);
      setBase(null);
      setFailure(null);
      setSaved(true);
    },
    onError: (error) => {
      setSaved(false);
      if (isApiError(error, "CONCURRENT_MODIFICATION")) setFailure("conflict");
      else if (isApiError(error, "EVENT_ARCHIVED", "INVALID_STATE_TRANSITION")) setFailure("state");
      else if (isApiError(error, "FORBIDDEN")) setFailure("forbidden");
      else if (isApiError(error, "VALIDATION_FAILED")) setFailure("length");
      else setFailure("retry");
    },
  });
  const mayWrite = permissions.data?.effective.includes("EVENT_UPDATE") ?? false;
  const canEdit = event.lifecycleStatus === "ENDED" && mayWrite;
  const stored = retrospective.data;
  const text = draft ?? stored?.text ?? "";

  function edit(next: string, version: number) {
    setDraft(next);
    setBase((current) => current ?? version);
    setSaved(false);
  }

  function loadLatest() {
    setDraft(null);
    setBase(null);
    setFailure(null);
    void reloadQuery(retrospective);
  }

  return (
    <OperatorShell
      title="회고"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${eventId}`}
      framed
      leading={
        <BackLink to={`/events/${eventId}`} label="행사 홈" />
      }
      action={
        event.lifecycleStatus === "ENDED" || event.lifecycleStatus === "ARCHIVED" ? (
          <ButtonLink variant="secondary" size={40} to={`/events/${eventId}/report`}>
            결과 보고서
          </ButtonLink>
        ) : undefined
      }
    >
      <div className="event-flow">
        <SurveyLink eventId={eventId} />
        {retrospective.isPending ? <p className="event-flow__body">불러오는 중이에요.</p> : null}
        {retrospective.isError ? (
          <>
            <p className="event-flow__body">불러오지 못했어요.</p>
            <RetryButton onClick={() => reloadQuery(retrospective)}>
              다시 시도
            </RetryButton>
          </>
        ) : null}
        {stored && stored.version > 0 ? (
          <p className="event-flow__meta">
            {stored.updatedAt ? formatSubmittedAt(stored.updatedAt) : ""}
            {stored.updatedByDisplayName ? ` · ${stored.updatedByDisplayName}` : ""} 저장
          </p>
        ) : null}
        {stored && canEdit ? (
          <>
            <label className="event-flow__body" htmlFor="retrospective-text">
              이 행사를 마치고 남길 내용을 적어 주세요.
            </label>
            <RetrospectiveDraft
              key={stored.version}
              eventId={eventId}
              value={text}
              disabled={save.isPending}
              onReplace={(next) => edit(next, stored.version)}
            />
            <textarea
              id="retrospective-text"
              className="event-flow__text"
              value={text}
              maxLength={RETROSPECTIVE_MAX}
              aria-describedby="retrospective-count"
              onChange={(change) => edit(change.target.value, stored.version)}
            />
            <p id="retrospective-count" className="event-flow__meta">
              {text.length.toLocaleString("ko-KR")} / {RETROSPECTIVE_MAX.toLocaleString("ko-KR")}자
            </p>
            {failure ? (
              <p className="event-flow__alert" role="alert">
                {sentenceLines(failureCopy(failure))}
              </p>
            ) : null}
            {failure === "conflict" ? (
              <Button type="button" variant="secondary" size={40} onClick={loadLatest}>
                최신 내용 불러오기
              </Button>
            ) : null}
            {saved ? (
              <p className="event-flow__body" role="status">
                저장했어요.
              </p>
            ) : null}
            <Button
              type="button"
              variant="primary"
              size={40}
              loading={save.isPending}
              disabled={save.isPending || failure === "conflict" || draft === null}
              onClick={() => save.mutate({ text, expectedVersion: base ?? stored.version })}
            >
              저장
            </Button>
          </>
        ) : null}
        {stored && !canEdit && stored.text ? <p className="event-flow__body event-flow__saved">{stored.text}</p> : null}
        {stored && !canEdit && !stored.text ? <p className="event-flow__body">{emptyCopy(event, mayWrite)}</p> : null}
      </div>
    </OperatorShell>
  );
}

function failureCopy(failure: Failure): string {
  if (failure === "conflict") return "다른 운영자가 먼저 저장했어요. 최신 내용을 불러온 뒤 다시 적어 주세요.";
  if (failure === "state") return "지금 행사 상태에서는 회고를 저장할 수 없어요.";
  if (failure === "forbidden") return "회고를 저장할 권한이 없어요.";
  if (failure === "length") return `회고는 ${RETROSPECTIVE_MAX.toLocaleString("ko-KR")}자까지 쓸 수 있어요.`;
  return "저장하지 못했어요. 잠시 후 다시 시도해 주세요.";
}

function emptyCopy(event: EventDetail, mayWrite: boolean): string {
  if (event.lifecycleStatus === "ARCHIVED") return "보관한 행사에는 회고를 쓸 수 없어요.";
  if (event.lifecycleStatus === "DRAFT" || event.lifecycleStatus === "ACTIVE") return "행사를 종료한 뒤에 회고를 쓸 수 있어요.";
  if (!mayWrite) return "아직 회고가 없어요.";
  return "";
}
