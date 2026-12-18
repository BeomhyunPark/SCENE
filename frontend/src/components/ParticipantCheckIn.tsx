import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { isApiError } from "../api/errors";
import { getParticipantCheckIn, type ParticipantCheckIn as CheckInState } from "../api/participantCheckIn";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { formatPublishedAt } from "./eventFormat";
import { useSessionGuard } from "./participant/sessionGuard";
import { participantCardQuery } from "./participant/updateTargets";
import "./ParticipantCheckIn.css";
import { qrPath } from "./qrPath";
import { RetryButton } from "./RetryButton";
import { sentenceLines } from "./sentenceLines";
import { useMemberId, withMember } from "./participant/familyContext";
import { useOnScreen } from "./useOnScreen";

/**
 * Arrival QR for the signed-in participant (#284, DEC-071). The value stays on screen if a later reload
 * fails. B6 (#549) keeps the last answer in the phone's offline copy (`offlineSnapshot.ts`) so the QR
 * opens without a connection (DEC-071: a fixed signed value can be shown offline); logout, a lost
 * session or another sign-in on the phone removes it. It reloads when
 * `updates.checkIn` changes (#425: the participant poll checks on focus, so the card does not refetch
 * on focus by itself), and the refresh button reloads on demand.
 *
 * While the QR is on screen and not yet checked in, it reads again every WATCH_MS (DEC-108, #793) so the
 * participant sees 도착 확인됨 a few seconds after the desk scans it. TanStack skips the interval while
 * the page is hidden; scrolled out of view, after the check-in or outside the event it stops. The QR shows
 * from the application on (DEC-111), but the desk can only scan once the event is ACTIVE, so `watch` (the
 * home's event status) keeps the 1-second read to ACTIVE.
 *
 * When this read sees the check-in change, 내 조·숙소 read again at once (DEC-110: they open at check-in),
 * without waiting for the next `updates.checkIn`.
 */
export function ParticipantCheckIn({
  eventId,
  watch,
  bare = false,
}: {
  eventId: string;
  watch: boolean;
  /** Inside the family card (DEC-135): the QR alone; the card has the sentence and 새로 고침. */
  bare?: boolean;
}) {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const onScreen = useOnScreen(box);
  const memberId = useMemberId();
  const query = useQuery({
    queryKey: withMember(queryKeys.participantCheckIn(eventId), memberId),
    queryFn: ({ signal }) => getParticipantCheckIn(signal, memberId),
    ...participantCardQuery,
    refetchInterval: (current) => (watch && onScreen && waiting(current.state.data) ? WATCH_MS : false),
    refetchIntervalInBackground: false,
  });
  useSessionGuard(query.error);
  useRevealOnCheckIn(eventId, query.data?.checkedIn);

  const refresh = (
    <RetryButton loading={query.isFetching} onClick={() => reloadQuery(query)}>
      새로 고침
    </RetryButton>
  );

  if (query.isPending) {
    return (
      <section className="participant-checkin" aria-label="도착 확인">
        <p className="participant-gate__body">도착 QR을 불러오는 중이에요.</p>
      </section>
    );
  }

  if (query.isError && !query.data) {
    return (
      <section className="participant-checkin" aria-label="도착 확인">
        <p className="participant-gate__body">{sentenceLines(errorText(query.error))}</p>
        {refresh}
      </section>
    );
  }

  const data = query.data!;
  return (
    <section ref={setBox} className="participant-checkin" aria-label="도착 확인">
      {data.departedAt ? <Arrived label="귀가 확인됨" at={data.departedAt} /> : data.checkedIn ? <Arrived at={data.checkedInAt} /> : null}
      {data.status === "AVAILABLE" && data.code ? (
        <>
          <QrCode value={data.code} />
          {bare || data.departedAt ? null : (
            <p className="participant-gate__body">
              {data.checkedIn ? "귀가할 때 접수처에 이 QR을 다시 보여 주세요." : "도착하면 접수처에 이 QR을 보여 주세요."} 화면 밝기를 올리면 더 잘 읽혀요.
            </p>
          )}
        </>
      ) : (
        <p className="participant-checkin__notice">{sentenceLines(statusText(data))}</p>
      )}
      {query.isError ? <p className="participant-gate__error">{sentenceLines("최신 상태를 못 가져왔어요. 연결을 확인하고 다시 눌러 주세요.")}</p> : null}
      {bare ? null : refresh}
    </section>
  );
}

/** How often the shown QR asks whether the desk has scanned it (DEC-108). */
export const WATCH_MS = 1000;

function waiting(data: CheckInState | undefined): boolean {
  return data?.status === "AVAILABLE" && !data.checkedIn;
}

function Arrived({ at, label = "도착 확인됨" }: { at: string | null; label?: string }) {
  const time = at ? formatPublishedAt(at) : "";
  return (
    <p className="participant-checkin__arrived" role="status">
      <strong>{label}</strong>
      {time ? <span> · {time}</span> : null}
    </p>
  );
}

export function QrCode({ value, label = "도착 QR" }: { value: string; label?: string }) {
  const { size, d } = qrPath(value);
  return (
    <div className="participant-checkin__qr">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${size} ${size}`}
        shapeRendering="crispEdges"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width={size} height={size} fill="#ffffff" />
        <path d={d} fill="#000000" />
      </svg>
    </div>
  );
}

function statusText(data: CheckInState): string {
  switch (data.status) {
    case "ENDED":
      return "행사가 끝났어요.";
    case "NOT_ELIGIBLE":
      return "신청을 취소해서 QR이 없어요. 접수처에 이름을 말해 주세요.";
    default:
      return "도착 QR을 보여 줄 수 없어요.";
  }
}

function errorText(error: unknown): string {
  if (isApiError(error, "RESOURCE_NOT_FOUND")) {
    return "QR을 아직 준비하고 있어요. 접수처에 이름을 말해 주세요.";
  }
  if (isApiError(error, "AUTHENTICATION_REQUIRED")) return "행사 주소로 다시 들어와 주세요.";
  return "도착 QR을 불러오지 못했어요.";
}

/** Reload 내 조·숙소 when `checkedIn` flips after the first answer (a check-in or an operator's cancel). */
function useRevealOnCheckIn(eventId: string, checkedIn: boolean | undefined) {
  const queryClient = useQueryClient();
  const last = useRef(checkedIn);
  useEffect(() => {
    const before = last.current;
    last.current = checkedIn;
    if (before === undefined || checkedIn === undefined || before === checkedIn) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.participantGroup(eventId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.participantRooms(eventId) });
  }, [eventId, checkedIn, queryClient]);
}
