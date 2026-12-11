import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import { draftRetrospective, getRetrospectiveDraftAvailable } from "../api/retrospectiveDraft";
import { AiCreditLine } from "./AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "./aiCredits";
import { AiButton } from "./AiButton";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { sentenceLines } from "./sentenceLines";

/**
 * "AI로 초안 생성" above the retrospective editor (DEC-101). One press puts a "잘된 점 / 아쉬운 점 / 다음에는"
 * draft in the editor. When the editor already has text, a dialog asks first, and "되돌리기" brings back
 * what was there before the press. Nothing is saved here: the operator still presses 저장. No key
 * on the server: no button, nothing else changes. The parent remounts this (key = saved version) so
 * a save clears the undo.
 */
export function RetrospectiveDraft({
  eventId,
  value,
  disabled,
  onReplace,
}: {
  eventId: string;
  value: string;
  disabled?: boolean;
  onReplace: (next: string) => void;
}) {
  const available = useQuery({
    queryKey: queryKeys.retrospectiveDraft,
    queryFn: ({ signal }) => getRetrospectiveDraftAvailable(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<"failed" | "limit" | "credits" | null>(null);
  const refreshCredits = useRefreshAiCredits(eventId);
  const [before, setBefore] = useState<string | null>(null);

  if (available.data !== true) return null;

  async function run() {
    setConfirming(false);
    const current = value;
    setPending(true);
    setFailure(null);
    try {
      const text = await draftRetrospective(eventId);
      onReplace(text);
      setBefore((earlier) => earlier ?? current);
    } catch (error) {
      setFailure(isApiError(error, "AI_CREDITS_EXHAUSTED") ? "credits" : isApiError(error, "AI_DAILY_LIMIT") ? "limit" : "failed");
    } finally {
      setPending(false);
      refreshCredits();
    }
  }

  function press() {
    if (value.trim().length > 0) setConfirming(true);
    else void run();
  }

  function undo() {
    if (before === null) return;
    onReplace(before);
    setBefore(null);
  }

  return (
    <div className="retro-draft">
      <AiButton type="button" variant="secondary" size={40} loading={pending} disabled={disabled || pending} onClick={press}>
        AI로 초안 생성
      </AiButton>
      <AiCreditLine eventId={eventId} />
      {failure ? (
        <p className="retro-draft__line" role="alert">
          {sentenceLines(`${failure === "credits" ? AI_CREDITS_EXHAUSTED_TEXT : failure === "limit" ? "오늘은 더 받을 수 없어요." : "초안을 받지 못했어요."} 적은 내용은 그대로예요.`)}
        </p>
      ) : null}
      {before !== null ? (
        <p className="retro-draft__line" role="status">
          {failure ? null : sentenceLines("초안을 채웠어요. 고쳐서 저장해 주세요. ")}
          {before.trim().length > 0 ? (
            <button type="button" className="retro-draft__undo scene-press scene-press--text" onClick={undo} disabled={pending}>
              되돌리기
            </button>
          ) : null}
        </p>
      ) : null}
      {confirming ? (
        <ConfirmDialog
          title="지금 글을 초안으로 바꿀까요?"
          dismiss="취소"
          onClose={() => setConfirming(false)}
          actions={
            <DialogAction variant="primary" onClick={() => void run()}>
              바꾸기
            </DialogAction>
          }
        >
          <p>바꾼 뒤 "되돌리기"로 지금 글로 돌아올 수 있어요.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
