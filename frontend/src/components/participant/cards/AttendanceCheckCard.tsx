import type { ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { answerOwnCheck, checkDay } from "../../../api/attendanceCheck";
import { Button } from "../../Button";
import { Status } from "../../Status";
import { useOwnCheck, useOwnCheckKey } from "../checkQuery";
import { useMemberId } from "../familyContext";
import { HomeCard } from "../HomeCard";
import { useParticipantFeed } from "../participantFeed";
import { participantPath } from "../participantTabs";

/** 참석 확인 (DEC-180): 변경 없음 / 변경 있음 until the last day. 변경 있음 opens 내 신청 with 수정하기 and 취소. */
export function AttendanceCheckCard({ name }: { /** In a family: whose answer it is, over the card. */ name?: string }) {
  const { eventId } = useParticipantFeed();
  const memberId = useMemberId();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const key = useOwnCheckKey(eventId);
  const check = useOwnCheck(eventId).data;
  const answer = useMutation({
    mutationFn: (changed: boolean) => answerOwnCheck(changed, memberId),
    onSuccess: (saved, changed) => {
      queryClient.setQueryData(key, saved);
      if (changed) navigate(participantPath(eventId, "me"));
    },
  });
  if (!check) return null;
  const done = check.state === "SAME" || check.state === "EDITED";
  if (done) {
    return under(
      name,
      <HomeCard
        title="참석 확인"
        action={<Status tone="success" indicator={false} label={check.state === "SAME" ? "변경 없음" : "수정 완료"} />}
      >
        {null}
      </HomeCard>,
    );
  }
  return under(
    name,
    <HomeCard title="참석 확인" action={<span className="participant-check__until">{checkDay(check.closesOn)}까지</span>}>
      <p className="participant-card__event">신청한 내용에 변경이 있나요?</p>
      <div className="participant-check__buttons">
        <Button type="button" variant="primary" size={48} loading={answer.isPending && answer.variables === false} onClick={() => answer.mutate(false)}>
          변경 없음
        </Button>
        <Button type="button" variant="secondary" size={48} loading={answer.isPending && answer.variables === true} onClick={() => answer.mutate(true)}>
          변경 있음
        </Button>
      </div>
      {answer.isError ? (
        <p className="participant-gate__error" role="alert">
          저장하지 못했어요. 다시 시도해 주세요.
        </p>
      ) : null}
    </HomeCard>,
  );
}

function under(name: string | undefined, card: ReactNode) {
  if (!name) return card;
  return (
    <section className="participant-member" aria-label={`${name} 참석 확인`}>
      <h2 className="participant-member__name">{name}</h2>
      {card}
    </section>
  );
}
