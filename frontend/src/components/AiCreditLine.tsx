import { useQuery } from "@tanstack/react-query";
import { getAiCredits, getSpaceAiCredits, type AiCredits } from "../api/aiCredits";
import { queryKeys } from "../api/queryKeys";
import "./AiCreditLine.css";
import { sentenceLines } from "./sentenceLines";

/**
 * One line under an AI button (#857): what the space has left this month, or that it is used up and
 * when it fills again. Nothing while loading or on an error: the button still works and the server
 * answers AI_CREDITS_EXHAUSTED itself.
 */
export function AiCreditLine({ eventId }: { eventId: string }) {
  const credits = useQuery({
    queryKey: queryKeys.aiCredits(eventId),
    queryFn: ({ signal }) => getAiCredits(eventId, signal),
    staleTime: 60_000,
    retry: false,
  });
  return <CreditLine credits={credits.data} />;
}

/** The same line where there is no event yet (DEC-191). */
export function SpaceAiCreditLine({ spaceId }: { spaceId: string }) {
  const credits = useQuery({
    queryKey: queryKeys.spaceAiCredits(spaceId),
    queryFn: ({ signal }) => getSpaceAiCredits(spaceId, signal),
    staleTime: 60_000,
    retry: false,
  });
  return <CreditLine credits={credits.data} />;
}

function CreditLine({ credits }: { credits: AiCredits | undefined }) {
  if (!credits) return null;
  const { remaining, resetsOn } = credits;
  return (
    <p className="ai-credit-line">
      {remaining > 0
        ? `이번 달 AI 크레딧 ${remaining.toLocaleString("ko-KR")} 남음`
        : sentenceLines(`이번 달 AI 크레딧을 다 썼어요. ${refillDay(resetsOn)}에 다시 채워져요.`)}
    </p>
  );
}

function refillDay(resetsOn: string): string {
  const [, month, day] = resetsOn.split("-").map(Number);
  return month && day ? `${month}월 ${day}일` : "다음 달 1일";
}
