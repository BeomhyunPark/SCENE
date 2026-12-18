import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { getFamilyCheckIn, type FamilyCheckIn } from "../../../api/participantCheckIn";
import { queryKeys } from "../../../api/queryKeys";
import { Button } from "../../Button";
import { formatPublishedAt } from "../../eventFormat";
import { ParticipantCheckIn, QrCode, WATCH_MS } from "../../ParticipantCheckIn";
import { useOnScreen } from "../../useOnScreen";
import { RetryButton } from "../../RetryButton";
import { sentenceLines } from "../../sentenceLines";
import { ForMember } from "../family";
import { useFamily } from "../familyContext";
import { HomeCard } from "../HomeCard";
import { useParticipantFeed } from "../participantFeed";
import { useSessionGuard } from "../sessionGuard";
import { participantCardQuery } from "../updateTargets";

/**
 * 도착 QR of a Kakao family (DEC-135): one QR the desk scans once for every child, then one line per
 * child with its arrival. A child's own QR opens under its line ("QR"), for a day only that child comes.
 * Reloads on `updates.checkIn` (the key sits under the person QR's) and every second while a child is
 * not in yet and the event is ACTIVE, as the person QR does (DEC-108). Without a family value (an older
 * server, or no QR secret) each child's own QR shows as before.
 */
export function FamilyCheckInCard() {
  const { eventId, home, participantId } = useParticipantFeed();
  const family = useFamily();
  const watch = home?.event.status === "ACTIVE";
  const [box, setBox] = useState<HTMLElement | null>(null);
  const onScreen = useOnScreen(box);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const query = useQuery({
    queryKey: queryKeys.participantFamilyCheckIn(eventId),
    queryFn: ({ signal }) => getFamilyCheckIn(signal),
    ...participantCardQuery,
    refetchInterval: (current) => (watch && onScreen && waiting(current.state.data) ? WATCH_MS : false),
    refetchIntervalInBackground: false,
  });
  const queryClient = useQueryClient();
  useSessionGuard(query.error);
  useRevealOnArrival(eventId, query.data);

  const memberIdOf = (id: string) => (id === participantId ? null : id);

  if (query.isError && !query.data) {
    // No family value: each child's own QR, stacked under its name as before (DEC-130 §6).
    return (
      <HomeCard title="도착 QR">
        <div className="participant-family-checkin">
          {family.map((member) => (
            <section key={member.participantId} className="participant-family-checkin__child" aria-label={member.name}>
              <p className="participant-family-checkin__name">{member.name}</p>
              <ForMember memberId={memberIdOf(member.participantId)}>
                <ParticipantCheckIn eventId={eventId} watch={watch} />
              </ForMember>
            </section>
          ))}
        </div>
      </HomeCard>
    );
  }

  if (query.isPending) {
    return (
      <HomeCard title="도착 QR">
        <p className="participant-gate__body">도착 QR을 불러오는 중이에요.</p>
      </HomeCard>
    );
  }

  const data = query.data!;
  const arrivals = new Map(data.members.map((member) => [member.participantId, member]));
  const allIn = data.members.length > 0 && data.members.every((member) => member.checkedIn);
  const allOut = data.members.length > 0 && data.members.every((member) => member.departedAt !== null);
  function toggle(id: string) {
    setOpened((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <HomeCard title="도착 QR">
      <section ref={setBox} className="participant-checkin participant-family-checkin" aria-label="가족 도착 확인">
        {data.status === "AVAILABLE" && data.code ? (
          <>
            <QrCode value={data.code} label="가족 도착 QR" />
            {allOut ? null : (
              <p className="participant-gate__body">
                {allIn ? "귀가할 때 접수처에 이 QR을 다시 보여 주세요." : "도착하면 접수처에 이 QR을 보여 주세요."} 화면 밝기를 올리면 더 잘 읽혀요.
              </p>
            )}
          </>
        ) : (
          <p className="participant-checkin__notice">{data.status === "ENDED" ? "행사가 끝났어요." : "도착 QR을 보여 줄 수 없어요."}</p>
        )}
        <ul className="participant-family-checkin__list" aria-label="아이별 도착">
          {family.map((member) => {
            const arrival = arrivals.get(member.participantId);
            const open = opened.has(member.participantId);
            return (
              <li key={member.participantId} className="participant-family-checkin__row">
                <div className="participant-family-checkin__line">
                  <span className="participant-family-checkin__name">{member.name}</span>
                  {arrival?.departedAt ? (
                    <span className="participant-family-checkin__arrived">귀가 확인됨 · {formatPublishedAt(arrival.departedAt)}</span>
                  ) : arrival?.checkedIn ? (
                    <span className="participant-family-checkin__arrived">
                      도착 확인됨{arrival.checkedInAt ? ` · ${formatPublishedAt(arrival.checkedInAt)}` : ""}
                    </span>
                  ) : null}
                  {data.status === "AVAILABLE" ? (
                    <span className="participant-family-checkin__toggle">
                      <Button
                        type="button"
                        variant="tertiary"
                        size={32}
                        aria-expanded={open}
                        aria-label={`${member.name} QR`}
                        onClick={() => toggle(member.participantId)}
                      >
                        {open ? "접기" : "QR"}
                      </Button>
                    </span>
                  ) : null}
                </div>
                {open ? (
                  <ForMember memberId={memberIdOf(member.participantId)}>
                    <ParticipantCheckIn eventId={eventId} watch={watch} bare />
                  </ForMember>
                ) : null}
              </li>
            );
          })}
        </ul>
        {query.isError ? <p className="participant-gate__error">{sentenceLines("최신 상태를 못 가져왔어요. 연결을 확인하고 다시 눌러 주세요.")}</p> : null}
        <RetryButton
          loading={query.isFetching}
          onClick={() => void queryClient.invalidateQueries({ queryKey: queryKeys.participantCheckIn(eventId) })}
        >
          새로 고침
        </RetryButton>
      </section>
    </HomeCard>
  );
}

function waiting(data: FamilyCheckIn | undefined): boolean {
  return data?.status === "AVAILABLE" && data.members.some((member) => !member.checkedIn);
}

/** 내 조·숙소 open at check-in (DEC-110): read them again when any child's arrival flips. */
function useRevealOnArrival(eventId: string, data: FamilyCheckIn | undefined) {
  const queryClient = useQueryClient();
  const signature = data ? data.members.map((member) => `${member.participantId}:${member.checkedIn}`).join(",") : undefined;
  const last = useRef(signature);
  useEffect(() => {
    const before = last.current;
    last.current = signature;
    if (before === undefined || signature === undefined || before === signature) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.participantGroup(eventId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.participantRooms(eventId) });
  }, [eventId, signature, queryClient]);
}
