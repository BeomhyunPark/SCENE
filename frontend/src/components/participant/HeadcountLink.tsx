import type { HeadcountNumbers } from "../../api/headcounts";
import { ButtonLink } from "../ButtonLink";
import { useMemberId } from "./familyContext";
import { useParticipantFeed } from "./participantFeed";

/** "인원 확인 38/40": opens the list on the home 내 차량 card and in 내 조, for those who count (DEC-176), until the event ends. */
export function HeadcountLink({ to, count, name }: { to: string; count: HeadcountNumbers; name: string }) {
  const memberId = useMemberId();
  const status = useParticipantFeed().home?.event.status;
  if (status === "ENDED" || status === "ARCHIVED") return null;
  return (
    <ButtonLink
      className="participant-headcount"
      size={48}
      to={to + (memberId ? `?for=${encodeURIComponent(memberId)}` : "")}
      aria-label={`${name} 인원 확인, ${count.total}명 중 ${count.present}명`}
    >
      인원 확인 {count.present}/{count.total}
    </ButtonLink>
  );
}
