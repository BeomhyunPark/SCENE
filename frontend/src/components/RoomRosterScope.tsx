import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { queryKeys } from "../api/queryKeys";
import { getParticipantSettings, updateRoomRosterScope, type RoomRosterScope } from "../api/rooms";
import type { Notice } from "./boardText";
import { ROSTER_SCOPE_LABEL } from "./roomBoardView";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

export function RosterScope({ eventId, maySet, status, published }: { eventId: string; maySet: boolean; status: string; published: boolean }) {
  const t = useSay();
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: queryKeys.participantSettings(eventId),
    queryFn: ({ signal }) => getParticipantSettings(eventId, signal),
    retry: false,
  });
  const [message, setMessage] = useState<Notice | null>(null);
  const [saving, setSaving] = useState(false);
  if (!settings.data) return null;
  const current = settings.data;

  async function save(scope: RoomRosterScope) {
    setSaving(true);
    setMessage(null);
    try {
      await updateRoomRosterScope(eventId, scope, current.version);
      setMessage({ tone: "success", text: `참가자가 ${ROSTER_SCOPE_LABEL[scope]} 보도록 바꿨어요.${published ? " 참가자 화면에 바로 반영돼요." : ""}` });
    } catch (error) {
      setMessage({
        tone: "error",
        text: isApiError(error, "CONCURRENT_MODIFICATION")
          ? "다른 운영자가 먼저 바꿨어요. 최신 값을 불러왔으니 다시 골라 주세요."
          : isApiError(error, "EVENT_ENDED")
            ? "종료한 행사라 바꾸지 않았어요."
            : isApiError(error, "EVENT_ARCHIVED")
              ? "보관한 행사라 바꾸지 않았어요."
              : isApiError(error, "FORBIDDEN")
            ? "행사 설정 권한이 없어 바꾸지 않았어요."
            : "공개 범위를 바꾸지 못했어요.",
      });
    }
    await queryClient.invalidateQueries({ queryKey: queryKeys.participantSettings(eventId) });
    setSaving(false);
  }

  return (
    <section className="event-rooms__scope" aria-labelledby="rooms-scope-title">
      <h2 id="rooms-scope-title" className="event-groups__subtitle">
        참가자가 보는 범위
      </h2>
      <p className="event-groups__muted">{sentenceLines(t`연락처·신청 답·숙박 밤·미배정 명단은 어떤 범위에서도 보이지 않아요. 조장은 범위와 상관없이 조원의 방을 볼 수 있어요.`)}</p>
      <div className="event-rooms__scope-options" role="radiogroup" aria-label="방 배정표 공개 범위">
        {(["ALL", "ROOMMATES", "MY_ROOM"] as const).map((scope) => (
          <label key={scope} className="event-rooms__scope-option">
            <input
              type="radio"
              name="rooms-scope"
              checked={current.roomRosterScope === scope}
              disabled={!maySet || saving}
              onChange={() => void save(scope)}
            />
            {ROSTER_SCOPE_LABEL[scope]}
            {scope === "ALL" ? " (기본)" : ""}
          </label>
        ))}
      </div>
      {!maySet ? (
        <p className="event-groups__muted">
          {status === "ENDED"
            ? "종료한 행사라 바꿀 수 없어요."
            : status === "ARCHIVED"
              ? "보관한 행사라 바꿀 수 없어요."
              : "공개 범위는 행사 설정 권한이 있는 운영자가 바꿔요."}
        </p>
      ) : null}
      {message ? (
        <p className={`event-groups__notice event-groups__notice--${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>
          {sentenceLines(message.text)}
        </p>
      ) : null}
    </section>
  );
}
