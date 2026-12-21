import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation, useNavigate, useParams } from "react-router";
import type { EventDetail } from "../api/events";
import { isApiError } from "../api/errors";
import { reopenEvent } from "../api/lifecycle";
import { queryKeys } from "../api/queryKeys";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { RetryButton } from "./RetryButton";
import { useEventOwner } from "./useEventOwner";
import "./EventFlow.css";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

const REASON_MAX = 500;

export function EventReopen() {
  const { eventId = "" } = useParams();
  const location = useLocation();
  const fromSettings = isRecord(location.state) && location.state.from === "settings";
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <ReopenBody event={event} spaceName={spaceName} fromSettings={fromSettings} />}
    </EventScreen>
  );
}

function ReopenBody({
  event,
  spaceName,
  fromSettings,
}: {
  event: EventDetail;
  spaceName?: string;
  fromSettings: boolean;
}) {
  const t = useSay();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const owner = useEventOwner(event.eventId);
  const [reason, setReason] = useState("");
  const [failed, setFailed] = useState<string | null>(null);
  const reopen = useMutation({
    mutationFn: () =>
      reopenEvent(event.eventId, { expectedLifecycleVersion: event.lifecycleVersion, reason: reason.trim() }),
    onSuccess: (result) => {
      queryClient.setQueryData<EventDetail>(queryKeys.event(event.eventId), {
        ...event,
        lifecycleStatus: result.lifecycleStatus,
        lifecycleVersion: result.lifecycleVersion,
      });
      navigate(`/events/${event.eventId}`, { replace: true });
    },
    onError: (error) => {
      if (isApiError(error) && error.status === 403) setFailed("forbidden");
      else if (isApiError(error, "CONCURRENT_MODIFICATION")) setFailed("conflict");
      else setFailed("retry");
    },
  });

  const back = <BackLink to={`/events/${event.eventId}/settings`} label="행사 설정" />;
  const shell = (children: ReactNode, leading?: ReactNode) => (
    <OperatorShell
      title="행사 다시 열기"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${event.eventId}`}
      framed
      leading={leading}
    >
      <div className="event-flow">{children}</div>
    </OperatorShell>
  );

  if (owner.isPending || reopen.isPending) {
    return shell(<p className="event-flow__body">불러오는 중이에요.</p>);
  }
  if (owner.isError) {
    return shell(
      <>
        <h2 className="event-flow__title">불러오지 못했어요</h2>
        <RetryButton onClick={() => owner.reload()}>다시 시도</RetryButton>
      </>,
    );
  }
  if (!owner.isOwner || failed === "forbidden") {
    return shell(
      <>
        <h2 className="event-flow__title">행사를 다시 열 수 없어요</h2>
        <p className="event-flow__body">행사 Owner만 다시 열 수 있어요.</p>
      </>,
      back,
    );
  }
  if (!fromSettings) return <Navigate to={`/events/${event.eventId}/settings`} replace />;
  if (event.lifecycleStatus !== "ENDED") {
    return shell(
      <>
        <h2 className="event-flow__title">지금은 다시 열 수 없어요</h2>
        <p className="event-flow__body">종료한 행사만 다시 열 수 있어요.</p>
      </>,
      back,
    );
  }
  if (failed === "conflict") {
    return shell(
      <>
        <h2 className="event-flow__title">다른 사람이 먼저 바꿨어요</h2>
        <p className="event-flow__body">행사를 다시 불러온 뒤 다시 열어 주세요.</p>
        <Button
          type="button"
          variant="secondary"
          size={40}
          onClick={() => {
            setFailed(null);
            void queryClient.invalidateQueries({ queryKey: queryKeys.event(event.eventId) });
          }}
        >
          다시 불러오기
        </Button>
      </>,
    );
  }

  return shell(
    <>
      <h2 className="event-flow__title">행사를 다시 열까요?</h2>
      <p className="event-flow__body">
        {sentenceLines(t`다시 열면 체크인·조·일정을 다시 고칠 수 있어요. 행사 첫날 전이면 준비 중으로 돌아가요. 신청은 자동으로 다시 열지 않아요.`)}
      </p>
      <label className="event-flow__body" htmlFor="reopen-reason">
        다시 여는 이유
      </label>
      <textarea
        id="reopen-reason"
        className="event-flow__text"
        value={reason}
        maxLength={REASON_MAX}
        onChange={(change) => setReason(change.target.value)}
      />
      {failed === "retry" ? <p className="event-flow__body">{sentenceLines("다시 열지 못했어요. 잠시 후 다시 시도해 주세요.")}</p> : null}
      <div className="event-flow__actions">
        <Button
          type="button"
          variant="primary"
          size={40}
          disabled={reason.trim().length === 0}
          onClick={() => reopen.mutate()}
        >
          행사 다시 열기
        </Button>
        <Button type="button" variant="secondary" size={40} onClick={() => navigate(`/events/${event.eventId}/settings`)}>
          그대로 두기
        </Button>
      </div>
    </>,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
