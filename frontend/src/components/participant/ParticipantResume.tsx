import { useMutation, useQuery } from "@tanstack/react-query";
import { Navigate, useSearchParams } from "react-router";
import { enterKakaoEvent, getKakaoEvents, type KakaoEvent } from "../../api/participant";
import { eventDateRange } from "../eventFormat";
import { KakaoButton } from "../KakaoButton";
import { ParticipantFrame } from "../ParticipantFrame";
import { EventCodeForm } from "../ParticipantEntryMenu";
import "../ParticipantEntryMenu.css";
import { lastEvent } from "./offlineSnapshot";
import { participantPath } from "./participantTabs";

/**
 * `/participate/` — the start address of the home-screen icon (B6 #549). The manifest is the same for
 * every event, so it opens the event this phone opened last. Without one, or back from "카카오로
 * 들어가기" without an event (#1240, `?kakao=`), Kakao finds the person's events and the event's code is
 * the other way in; `?kakao=pick` lists the account's events.
 */
export function ParticipantResume() {
  const [search] = useSearchParams();
  const kakao = search.get("kakao");
  const eventId = lastEvent();
  if (kakao === "pick") return <KakaoPick />;
  if (eventId && !kakao) return <Navigate to={participantPath(eventId, "home")} replace />;
  return <Start notice={kakaoNotice(kakao)} />;
}

function Start({ notice }: { notice: string | null }) {
  return (
    <ParticipantFrame title="들어가기">
      {notice ? (
        <p className="participant-gate__error" role="alert">
          {notice}
        </p>
      ) : null}
      <KakaoButton label="카카오로 들어가기" mockTarget="/participate?kakao=pick" />
      <EventCodeForm />
    </ParticipantFrame>
  );
}

function KakaoPick() {
  const events = useQuery({ queryKey: ["kakao-events"], queryFn: ({ signal }) => getKakaoEvents(signal), retry: false });
  const enter = useMutation({
    mutationFn: (event: KakaoEvent) => enterKakaoEvent(event.eventId),
    onSuccess: (location) => window.location.assign(location),
  });
  if (events.isPending) return <ParticipantFrame title="내 행사" />;
  if (events.isError || enter.isError) return <Start notice={kakaoNotice("failed")} />;
  if (events.data.length === 0) return <Start notice={kakaoNotice("not_found")} />;
  return (
    <ParticipantFrame title="내 행사">
      <ul className="participant-pick">
        {events.data.map((event) => (
          <li key={event.eventId}>
            <button
              type="button"
              className="participant-pick__event"
              disabled={enter.isPending}
              onClick={() => enter.mutate(event)}
            >
              <span className="participant-pick__name">{event.name}</span>
              <span className="participant-pick__date">{eventDateRange(event)}</span>
            </button>
          </li>
        ))}
      </ul>
    </ParticipantFrame>
  );
}

/** One line for the way back from Kakao; nothing when the person simply opened the address. */
function kakaoNotice(kakao: string | null): string | null {
  if (kakao === "not_found") return "이 카카오로 신청한 행사가 없어요.";
  if (kakao === "failed") return "카카오 로그인을 마치지 못했어요. 다시 해 주세요.";
  if (kakao === "unavailable") return "지금은 카카오로 들어갈 수 없어요. 행사 코드로 들어가 주세요.";
  return null;
}
