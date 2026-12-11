import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { isApiError } from "../../api/errors";
import type { NoticeAudienceType } from "../../api/notices";
import { getNoticePolishAvailable, polishNotice } from "../../api/noticePolish";
import {
  NOTICE_POLISH_TONES,
  readNoticePolishTone,
  rememberNoticePolishTone,
  type NoticePolishTone,
} from "../../api/noticePolishTone";
import { queryKeys } from "../../api/queryKeys";
import { AiCreditLine } from "../AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "../aiCredits";
import { AiButton } from "../AiButton";
import { ChoiceChips } from "../ChoiceChips";
import { CopyButton } from "../CopyButton";
import { useEntryAddress } from "../useEntryAddress";
import { noticeShareText } from "./noticeCopy";
import { sentenceLines } from "../sentenceLines";

type Text = { title: string; body: string };

/**
 * "AI로 다듬기" under the notice body (DEC-099). One press sends the title and body, puts the draft in the
 * fields and shows the group chat text. "되돌리기" brings back what was there before the press.
 * Nothing is saved here: the operator still presses 발행 or 초안으로 저장. No key on the server: no
 * button, nothing else changes.
 */
export function NoticePolish({
  eventId,
  value,
  audience,
  disabled,
  onReplace,
}: {
  eventId: string;
  value: Text;
  audience: NoticeAudienceType;
  disabled?: boolean;
  onReplace: (next: Text) => void;
}) {
  const available = useQuery({
    queryKey: queryKeys.noticePolish,
    queryFn: ({ signal }) => getNoticePolishAvailable(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const { address } = useEntryAddress(eventId);
  const [tone, setTone] = useState<NoticePolishTone>(readNoticePolishTone);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<"failed" | "limit" | "credits" | null>(null);
  const refreshCredits = useRefreshAiCredits(eventId);
  const [result, setResult] = useState<{ before: Text; shareText: string } | null>(null);

  if (available.data !== true) return null;

  async function run() {
    const before = { title: value.title, body: value.body };
    setPending(true);
    setFailure(null);
    try {
      const draft = await polishNotice(eventId, { title: before.title.trim(), body: before.body.trim(), audience, tone });
      onReplace({ title: draft.title, body: draft.body });
      setResult({ before: result?.before ?? before, shareText: draft.shareText });
    } catch (error) {
      setFailure(isApiError(error, "AI_CREDITS_EXHAUSTED") ? "credits" : isApiError(error, "AI_DAILY_LIMIT") ? "limit" : "failed");
    } finally {
      setPending(false);
      refreshCredits();
    }
  }

  function undo() {
    if (!result) return;
    onReplace(result.before);
    setResult(null);
  }

  function pickTone(next: NoticePolishTone) {
    setTone(next);
    rememberNoticePolishTone(next);
  }

  const share = result && audience !== "STAFF" ? noticeShareText({ title: "", body: result.shareText }, address ?? "") : null;

  return (
    <div className="notice-polish">
      <ChoiceChips
        className="notice-polish__tones"
        aria-label="말투"
        options={NOTICE_POLISH_TONES.map((option) => ({ value: option.value, label: option.label }))}
        value={tone}
        onChange={pickTone}
      />
      <AiButton
        type="button"
        variant="secondary"
        size={40}
        loading={pending}
        disabled={disabled || pending || value.body.trim().length === 0}
        onClick={() => void run()}
      >
        AI로 다듬기
      </AiButton>
      <AiCreditLine eventId={eventId} />
      {failure ? (
        <p className="notice-polish__line" role="alert">
          {sentenceLines(`${failure === "credits" ? AI_CREDITS_EXHAUSTED_TEXT : failure === "limit" ? "오늘은 더 다듬을 수 없어요." : "다듬지 못했어요."} 적은 내용은 그대로예요.`)}
        </p>
      ) : null}
      {result ? (
        <div className="notice-polish__result" role="status">
          <p className="notice-polish__line">
            다듬은 글로 바꿨어요.{" "}
            <button type="button" className="notice-polish__undo scene-press scene-press--text" onClick={undo} disabled={pending}>
              되돌리기
            </button>
          </p>
          {share ? (
            <div className="notice-polish__share">
              <p className="notice-polish__label">단체 대화방 공유 문구</p>
              <p className="notice-text">{share}</p>
              <CopyButton label="공유 문구 복사" copy={share} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
