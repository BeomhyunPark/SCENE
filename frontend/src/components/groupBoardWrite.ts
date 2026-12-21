import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import type { GroupBoard } from "../api/groups";
import { queryKeys } from "../api/queryKeys";
import { commonFailure, type BoardWords, type Notice } from "./boardText";
import type { ConflictReport } from "./GroupConflictPanel";
import { applyPlan, type DropPlan } from "./groupDrop";
import { useSay } from "./eventWordsContext";

export const WORDS: BoardWords = { subject: `조 편성`, board: "편성판" };

/**
 * 조 편성판의 저장 흐름: 저장 중(busy), 아래에 뜨는 알림, 먼저 바뀐 사람 안내(conflict)와, 쓰고 나서 편성판을 다시
 * 읽는 write(), 끌어 놓은 결과를 먼저 보여 주는 showFirst(). 옮기기·조 관리·공개가 모두 이것을 거친다.
 */
export function useGroupBoardWrite(eventId: string) {
  const t = useSay();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [conflict, setConflict] = useState<ConflictReport | null>(null);
  const [busy, setBusy] = useState(false);

  // 알림은 화면 아래에 떠서 잠시 뒤 사라진다. 줄을 끼워 넣지 않으니 조장 표시·옮기기 때 화면이 밀리지 않는다.
  useEffect(() => {
    if (!notice || notice.tone === "error") return;
    const timer = window.setTimeout(() => setNotice((current) => (current === notice ? null : current)), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function reload() {
    return queryClient.invalidateQueries({ queryKey: queryKeys.groupBoard(eventId) });
  }

  /** Runs a write, reads the board again, then shows the outcome, so the message never runs ahead of the board. */
  async function write(action: () => Promise<string | Notice | null>, failure: (error: unknown) => string) {
    setBusy(true);
    setNotice(null);
    setConflict(null);
    let outcome: Notice | null = null;
    try {
      const done = await action();
      if (done) outcome = typeof done === "string" ? { tone: "success", text: done } : done;
    } catch (error) {
      if (isApiError(error, "EVENT_ENDED", "EVENT_ARCHIVED")) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
      }
      if (isApiError(error, "FORBIDDEN")) {
        void queryClient.invalidateQueries({ queryKey: ["events", eventId, "operators"] });
      }
      outcome = { tone: "error", text: commonFailure({ ...WORDS, subject: t(WORDS.subject) }, error) ?? failure(error) };
    }
    await reload();
    setNotice(outcome);
    setBusy(false);
  }

  /** Shows the plan at once; the reload after the request puts the board back if the server refused it. */
  async function showFirst(plan: DropPlan) {
    await queryClient.cancelQueries({ queryKey: queryKeys.groupBoard(eventId) });
    queryClient.setQueryData<GroupBoard>(queryKeys.groupBoard(eventId), (current) => (current ? applyPlan(current, plan) : current));
  }

  return { queryClient, notice, setNotice, conflict, setConflict, busy, setBusy, reload, write, showFirst };
}

export type GroupBoardWrite = ReturnType<typeof useGroupBoardWrite>;
