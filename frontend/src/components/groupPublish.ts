import { useState } from "react";
import { isApiError } from "../api/errors";
import { problemCount, publishGroups, type GroupBoard } from "../api/groups";
import type { GroupBoardWrite } from "./groupBoardWrite";
import type { Publishing } from "./GroupPublishDialog";
import { useSay } from "./eventWordsContext";

/** 공개 (#302): 확인 창의 상태(publishing)와, 이 화면이 보여 주는 편성판 버전을 보내는 publish(). */
export function useGroupPublish({ eventId, board, saving }: { eventId: string; board: GroupBoard; saving: GroupBoardWrite }) {
  const t = useSay();
  const { write } = saving;
  const [publishing, setPublishing] = useState<Publishing | null>(null);

  /**
   * Sends the version this screen shows. CONFIRMATION_REQUIRED and a version conflict keep the dialog open
   * (the board is read again first); anything else closes it and reports through write().
   */
  function publish(confirmUnassigned: boolean) {
    const expected = board.boardVersion;
    void write(
      async () => {
        try {
          const result = await publishGroups(eventId, expected, confirmUnassigned);
          setPublishing(null);
          if (result.result === "ALREADY_PUBLISHED") {
            return { tone: "info", text: t`참가자에게 보이는 조 편성과 같아서 새로 공개하지 않았어요.` };
          }
          return t`참가자에게 공개했어요. 조가 바뀐 사람 ${result.changedParticipantCount.toLocaleString("ko-KR")}명${
            result.unassignedCount > 0 ? ` · 미배정 ${result.unassignedCount.toLocaleString("ko-KR")}명` : ""
          }`;
        } catch (error) {
          if (isApiError(error, "CONFIRMATION_REQUIRED")) {
            setPublishing({ unassigned: problemCount(error, "unassignedCount") ?? board.publication.unassignedCount, stale: false });
            return null;
          }
          if (isApiError(error, "CONCURRENT_MODIFICATION")) {
            setPublishing({ unassigned: null, stale: true });
            return null;
          }
          setPublishing(null);
          throw error;
        }
      },
      () => "공개하지 못했어요. 편성판을 다시 불러왔어요.",
    );
  }

  return { publishing, setPublishing, publish };
}
