import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { getPrivacyCleanup } from "../api/privacyCleanup";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { Button } from "./Button";
import { formatSubmittedAt } from "./eventFormat";
import { RetryButton } from "./RetryButton";
import "./PrivacyCleanup.css";
import { sentenceLines } from "./sentenceLines";

/**
 * 행사 설정의 위험 구역 (DEC-113): an ended or archived event, shown to its Owner only. Opens the
 * 개인정보 삭제 page; after a run it says when. Copy is a draft (no Figma frame for this action).
 */
export function PrivacyZone({ eventId }: { eventId: string }) {
  const navigate = useNavigate();
  const state = useQuery({
    queryKey: queryKeys.privacyCleanup(eventId),
    queryFn: ({ signal }) => getPrivacyCleanup(eventId, signal),
  });

  let body;
  if (state.isPending) {
    body = <p className="privacy-zone__body">불러오는 중이에요.</p>;
  } else if (state.isError) {
    body = (
      <>
        <p className="privacy-zone__body">불러오지 못했어요.</p>
        <RetryButton onClick={() => reloadQuery(state)}>다시 시도</RetryButton>
      </>
    );
  } else if (state.data.participants > 0) {
    body = (
      <>
        <p className="privacy-zone__body">{sentenceLines("이름·전화번호·신청 답을 지우고 인원·식수 숫자만 남겨요. 되돌릴 수 없어요.")}</p>
        <Button
          type="button"
          variant="danger"
          size={40}
          onClick={() => navigate(`/events/${eventId}/privacy`, { state: { from: "settings" } })}
        >
          개인정보 삭제
        </Button>
      </>
    );
  } else if (state.data.lastRun) {
    body = <p className="privacy-zone__body">{formatSubmittedAt(state.data.lastRun.executedAt)}에 지웠어요.</p>;
  } else {
    body = <p className="privacy-zone__body">이 행사에 등록된 참가자 개인정보가 없어요.</p>;
  }

  return (
    <section className="privacy-zone" aria-labelledby="privacy-zone-title">
      <h3 id="privacy-zone-title" className="privacy-zone__title">
        참가자 개인정보
      </h3>
      {body}
    </section>
  );
}
