import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation, useNavigate, useParams } from "react-router";
import { downloadApplicationsCsv } from "../api/applications";
import type { EventDetail } from "../api/events";
import { isApiError } from "../api/errors";
import { getPrivacyCleanup, runPrivacyCleanup } from "../api/privacyCleanup";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { BackLink } from "./BackLink";
import { Button } from "./Button";
import { DownloadIcon } from "./Icon";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { RetryButton } from "./RetryButton";
import { useEventOwner } from "./useEventOwner";
import "./EventCreate.css";
import "./EventFlow.css";
import "./PrivacyCleanup.css";
import { sentenceLines } from "./sentenceLines";

/**
 * 참가자 개인정보 삭제 (DEC-113): the event Owner downloads the list first, types the event name, and
 * deletes. Reached from 행사 설정 only. Copy is a draft (no Figma frame for this action).
 */
export function EventPrivacyCleanup() {
  const { eventId = "" } = useParams();
  const location = useLocation();
  const fromSettings =
    typeof location.state === "object" && location.state !== null && (location.state as { from?: unknown }).from === "settings";
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <CleanupBody event={event} spaceName={spaceName} fromSettings={fromSettings} />}
    </EventScreen>
  );
}

function CleanupBody({ event, spaceName, fromSettings }: { event: EventDetail; spaceName?: string; fromSettings: boolean }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const owner = useEventOwner(event.eventId);
  const state = useQuery({
    queryKey: queryKeys.privacyCleanup(event.eventId),
    queryFn: ({ signal }) => getPrivacyCleanup(event.eventId, signal),
    // Only the Owner may read it (a Manager gets 403); a Manager sees the Owner notice, not a failed load.
    enabled: owner.isOwner,
  });
  const [typed, setTyped] = useState("");
  const [failed, setFailed] = useState<string | null>(null);
  const [downloadFailed, setDownloadFailed] = useState(false);
  const settings = `/events/${event.eventId}/settings`;

  const download = useMutation({
    mutationFn: () => downloadApplicationsCsv(event.eventId),
    onSuccess: ({ blob, fileName }) => {
      setDownloadFailed(false);
      saveFile(blob, fileName);
    },
    onError: () => setDownloadFailed(true),
  });
  const run = useMutation({
    mutationFn: () => runPrivacyCleanup(event.eventId, typed.trim()),
    onSuccess: (result) => {
      queryClient.setQueryData(queryKeys.privacyCleanup(event.eventId), result);
      void queryClient.invalidateQueries({ queryKey: ["events", event.eventId] });
      navigate(settings, { replace: true });
    },
    onError: (error) => {
      if (isApiError(error) && error.status === 403) setFailed("forbidden");
      else if (isApiError(error, "VALIDATION_FAILED")) setFailed("name");
      else setFailed("retry");
    },
  });

  const shell = (children: ReactNode) => (
    <OperatorShell
      title="개인정보 삭제"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${event.eventId}`}
      framed
      leading={<BackLink to={settings} label="행사 설정" />}
    >
      <div className="event-flow">{children}</div>
    </OperatorShell>
  );

  const loading = shell(<p className="event-flow__body">불러오는 중이에요.</p>);
  const loadFailed = shell(
    <>
      <h2 className="event-flow__title">불러오지 못했어요</h2>
      <RetryButton onClick={() => Promise.all([owner.reload(), reloadQuery(state)])}>다시 시도</RetryButton>
    </>,
  );
  if (owner.isPending) return loading;
  if (owner.isError) return loadFailed;
  const forbidden = isApiError(state.error) && state.error.status === 403;
  if (!owner.isOwner || failed === "forbidden" || forbidden) {
    return shell(<p className="event-flow__body">행사 Owner만 지울 수 있어요.</p>);
  }
  if (state.isPending) return loading;
  if (state.isError) return loadFailed;
  if (!fromSettings || state.data.participants === 0) return <Navigate to={settings} replace />;
  if (event.lifecycleStatus !== "ENDED" && event.lifecycleStatus !== "ARCHIVED") {
    return shell(<p className="event-flow__body">종료된 행사만 지울 수 있어요.</p>);
  }

  const count = state.data.participants;
  const matches = typed.trim() === event.name;
  return shell(
    <>
      <h2 className="event-flow__title">참가자 {count}명의 개인정보를 지울까요?</h2>
      <p className="event-flow__body">{sentenceLines("이름·전화번호·신청 답을 지우고 인원·식수 숫자만 남겨요. 되돌릴 수 없어요.")}</p>
      <Button type="button" variant="secondary" size={40} disabled={download.isPending} onClick={() => download.mutate()}>
        <DownloadIcon />
        명단 내려받기
      </Button>
      {downloadFailed ? <p className="event-flow__alert">{sentenceLines("내려받지 못했어요. 잠시 후 다시 시도해 주세요.")}</p> : null}
      <div className="event-create__field privacy-cleanup__name">
        <label className="event-create__label" htmlFor="privacy-cleanup-name">
          행사 이름을 입력해 주세요
        </label>
        <span className="event-create__control">
          <input
            id="privacy-cleanup-name"
            value={typed}
            placeholder={event.name}
            autoComplete="off"
            onChange={(change) => {
              setFailed(null);
              setTyped(change.target.value);
            }}
          />
        </span>
      </div>
      {failed === "name" ? <p className="event-flow__alert">행사 이름이 맞지 않아요.</p> : null}
      {failed === "retry" ? <p className="event-flow__alert">{sentenceLines("지우지 못했어요. 잠시 후 다시 시도해 주세요.")}</p> : null}
      <div className="event-flow__actions">
        <Button type="button" variant="danger" size={40} disabled={!matches || run.isPending} onClick={() => run.mutate()}>
          개인정보 삭제
        </Button>
        <Button type="button" variant="secondary" size={40} onClick={() => navigate(settings)}>
          그대로 두기
        </Button>
      </div>
    </>,
  );
}

function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
