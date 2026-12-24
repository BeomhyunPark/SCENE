import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { confirmSeat, drawCapacity, getCapacity, type WaitingApplicant } from "../api/capacity";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import { refreshAfterStatusChange } from "./applicationStatus";
import { Button } from "./Button";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { formatSubmittedAt } from "./eventFormat";
import "./CapacityRoster.css";

/**
 * The 정원 line over 참가 현황 (DEC-158, #1425): seats, seated and waiting, and 뽑기 for a lottery
 * not drawn yet. After the draw it shows when and who drew, kept on the server. Nothing shows for
 * an event without seats.
 */
export function CapacityBar({ eventId, mayWrite }: { eventId: string; mayWrite: boolean }) {
  const queryClient = useQueryClient();
  const capacity = useQuery({ queryKey: queryKeys.capacity(eventId), queryFn: ({ signal }) => getCapacity(eventId, signal) });
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const state = capacity.data;
  const settings = state?.settings;
  if (!state || !settings) return null;
  const beforeDraw = settings.method === "LOTTERY" && settings.draw === null;
  const free = Math.max(0, settings.seats - state.confirmed);

  async function draw() {
    setBusy(true);
    setFailure("");
    try {
      queryClient.setQueryData(queryKeys.capacity(eventId), await drawCapacity(eventId));
      refreshAfterStatusChange(queryClient, eventId);
      setAsking(false);
    } catch (caught) {
      setFailure(isApiError(caught, "INVALID_STATE_TRANSITION") ? "이미 뽑았어요." : "뽑지 못했어요. 다시 시도해 주세요.");
      void queryClient.invalidateQueries({ queryKey: queryKeys.capacity(eventId) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="capacity-bar" aria-label="정원">
      {beforeDraw ? (
        <p className="capacity-bar__counts">
          <span>
            정원 <strong>{settings.seats}</strong>
          </span>
          {state.confirmed > 0 ? (
            <span>
              미리 확정 <strong>{state.confirmed}</strong>
            </span>
          ) : null}
          <span>
            추첨 대기 <strong>{state.waiting}</strong>
          </span>
        </p>
      ) : (
        <p className="capacity-bar__counts">
          <span>
            확정 <strong>{state.confirmed}</strong>
            <small> / {settings.seats}</small>
          </span>
          <span>
            대기 <strong>{state.waiting}</strong>
          </span>
        </p>
      )}
      {settings.draw ? (
        <p className="capacity-bar__drawn">
          {formatSubmittedAt(settings.draw.drawnAt)}
          {settings.draw.drawnBy ? ` · ${settings.draw.drawnBy} 뽑음` : " 뽑음"}
        </p>
      ) : null}
      {beforeDraw && mayWrite ? (
        <Button type="button" variant="primary" size={40} disabled={state.waiting === 0} onClick={() => setAsking(true)}>
          뽑기
        </Button>
      ) : null}
      {failure && !asking ? (
        <p className="capacity-bar__alert" role="alert">
          {failure}
        </p>
      ) : null}
      {asking ? (
        <ConfirmDialog
          title={`${Math.min(free, state.waiting)}명을 뽑을까요?`}
          dismiss="닫기"
          dismissDisabled={busy}
          onClose={() => !busy && setAsking(false)}
          actions={
            <DialogAction variant="primary" loading={busy} onClick={() => void draw()}>
              뽑기
            </DialogAction>
          }
        >
          <p>
            {state.waiting}명 중에서 뽑아요. 가족은 함께 뽑혀요.
            <br />한 번만 뽑을 수 있어요.
          </p>
          {failure ? (
            <p className="capacity-bar__alert" role="alert">
              {failure}
            </p>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </section>
  );
}

/** The waiting line, opened by the "대기 N" chip like 취소 이력: not in the table or any count. */
export function WaitingList({
  eventId,
  waiting,
  mayWrite,
}: {
  eventId: string;
  waiting: WaitingApplicant[];
  mayWrite: boolean;
}) {
  const queryClient = useQueryClient();
  const capacity = useQuery({ queryKey: queryKeys.capacity(eventId), queryFn: ({ signal }) => getCapacity(eventId, signal) });
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState("");
  const settings = capacity.data?.settings;
  const beforeDraw = settings?.method === "LOTTERY" && settings.draw === null;

  async function confirm(person: WaitingApplicant) {
    setBusy(person.participantId);
    setFailure("");
    try {
      await confirmSeat(eventId, person.participantId);
      refreshAfterStatusChange(queryClient, eventId);
    } catch {
      setFailure("확정하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="withdrawn waiting-list" aria-labelledby="waiting-title">
      <h3 id="waiting-title" className="withdrawn__title">
        대기 {waiting.length}명
      </h3>
      {failure ? (
        <p className="withdraw__alert" role="alert">
          {failure}
        </p>
      ) : null}
      <ul className="withdrawn__list">
        {waiting.map((person) => (
          <li key={person.participantId} className="withdrawn__item">
            <div className="withdrawn__who">
              <strong>
                {person.name || "이름 없음"}
                {person.family > 1 ? <span className="waiting-list__family">가족 {person.family}</span> : null}
              </strong>
              <span className="withdrawn__when">{person.appliedAt ? `${formatSubmittedAt(person.appliedAt)} 신청` : null}</span>
            </div>
            <span className="waiting-list__seat">{person.position === null ? "추첨 대기" : `대기 ${person.position}번`}</span>
            {mayWrite ? (
              <Button
                type="button"
                variant="secondary"
                size={32}
                loading={busy === person.participantId}
                disabled={busy !== null}
                onClick={() => void confirm(person)}
              >
                {beforeDraw ? "미리 확정" : "확정하기"}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
