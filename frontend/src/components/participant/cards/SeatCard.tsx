import type { ReactNode } from "react";
import { useMemberId } from "../familyContext";
import { HomeCard } from "../HomeCard";
import { useParticipantFeed } from "../participantFeed";
import type { ParticipantSeat } from "../../../api/capacity";

/** 정원 (DEC-158): the seat of the person this card is for, or null when they hold one. */
export function useSeat(): ParticipantSeat | null {
  const { home, participantId } = useParticipantFeed();
  const memberId = useMemberId();
  return home?.seats[memberId ?? participantId] ?? null;
}

/**
 * "내 자리" for a person waiting for a seat. While they wait, their 도착 QR, 조, 방, 차량 and 회비
 * stay hidden: they are not in any of those until they are seated.
 */
export function SeatGate({ children }: { children: ReactNode }) {
  return useSeat() ? <SeatCard /> : <>{children}</>;
}

export function SeatCard() {
  const seat = useSeat();
  if (!seat) return null;
  return (
    <HomeCard title="내 자리" className="participant-seat">
      <p className="participant-seat__state">
        {seat.beforeDraw ? "추첨 전" : seat.method === "MANUAL" || seat.position === null ? "확정 전" : `대기 ${seat.position}번째`}
      </p>
      <p className="participant-seat__line">
        {seat.beforeDraw ? "신청 마감 뒤 추첨해요. 결과는 알려 드려요." : seat.method === "MANUAL" || seat.position === null ? "확정되면 알려 드려요." : "자리가 나면 알려 드려요."}
      </p>
    </HomeCard>
  );
}
