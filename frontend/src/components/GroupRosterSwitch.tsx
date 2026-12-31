import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isApiError } from "../api/errors";
import { getParticipantSettings, saveParticipantSettings, type ParticipantSettings } from "../api/participantSettings";
import { queryKeys } from "../api/queryKeys";
import { Switch } from "./Switch";
import { formatPublishedAt } from "./eventFormat";
import { sentenceLines } from "./sentenceLines";
import { useSay } from "./eventWordsContext";

/**
 * "조원 명단 공개" (DEC-083 §2, F3 #453): whether ordinary members see their group's names, 또래 and 성별.
 * It sits on the 조 편성 screen under the publish line because it decides what the published groups
 * show to participants, next to the button that publishes them. Leaders always see their members.
 * Saving sends the version this screen read; a `409 CONCURRENT_MODIFICATION` reads the setting again
 * and says so, without saving. `EVENT_UPDATE` writes; without it the state shows without the button.
 * An ended or archived event is read-only (#802, #906). A change shows on participant phones through `updates.group`.
 */
export function GroupRosterSwitch({ eventId, canWrite, status }: { eventId: string; canWrite: boolean; status: string }) {
  const t = useSay();
  const queryClient = useQueryClient();
  const key = queryKeys.participantSettings(eventId);
  const settings = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getParticipantSettings(eventId, signal),
    retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
  });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const ended = status === "ENDED";
  const archived = status === "ARCHIVED";
  const closed = ended || archived;

  if (settings.isError && isApiError(settings.error) && settings.error.status === 403) return null;

  async function change(current: ParticipantSettings, next: boolean) {
    setMessage(null);
    setPending(true);
    try {
      const saved = await saveParticipantSettings(eventId, { groupRosterVisibleToMembers: next, expectedVersion: current.version });
      queryClient.setQueryData(key, saved);
    } catch (caught) {
      if (isApiError(caught, "CONCURRENT_MODIFICATION")) {
        await queryClient.invalidateQueries({ queryKey: key });
        setMessage({ tone: "info", text: "그사이 다른 운영자가 바꿔서 저장하지 않았어요. 지금 설정을 다시 불러왔어요." });
      } else {
        setMessage({ tone: "error", text: failure(caught) });
      }
    } finally {
      setPending(false);
    }
  }

  const data = settings.data;
  let state;
  if (!data) {
    state = <p>{settings.isError ? "설정을 불러오지 못했어요." : "설정을 불러오는 중이에요."}</p>;
  } else {
    const on = data.groupRosterVisibleToMembers;
    const updated = data.updatedAt ? formatPublishedAt(data.updatedAt) : "";
    state = (
      <p>
        {on ? t`조원은 같은 조원의 이름/또래/성별만 볼 수 있어요.` : t`조원은 조 이름과 조장 이름만 볼 수 있어요.`}
        {/* A phone shows the one sentence the switch changes (#1534). */}
        <span className="event-groups__roster-switch-more">
          {" "}
          {sentenceLines(t`조장은 자기 조원 명단과 도착 여부를 볼 수 있어요. 연락처 및 기타 개인정보는 조장에게만 보여요.`)}
        </span>
        {updated ? (
          <span className="event-groups__muted">
            {" "}
            마지막 변경 {updated}
            {data.updatedByDisplayName ? ` · ${data.updatedByDisplayName}` : ""}
          </span>
        ) : null}
      </p>
    );
  }

  return (
    <section className="event-groups__roster-switch" aria-labelledby="groups-roster-switch-title">
      <div className="event-groups__roster-switch-copy">
        <h3 id="groups-roster-switch-title">{t`조원 명단 공개`}</h3>
        {state}
      </div>
      {data && canWrite && !closed ? (
        <Switch
          aria-labelledby="groups-roster-switch-title"
          checked={data.groupRosterVisibleToMembers}
          pending={pending}
          onChange={(next) => void change(data, next)}
        />
      ) : null}
      {data && closed ? <p className="event-groups__muted">{ended ? "종료한 행사라 바꿀 수 없어요." : "보관한 행사라 바꿀 수 없어요."}</p> : null}
      {message ? (
        <p className={`event-groups__notice event-groups__notice--${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>
          {sentenceLines(message.text)}
        </p>
      ) : null}
    </section>
  );
}

function failure(caught: unknown): string {
  if (isApiError(caught, "FORBIDDEN")) return "행사 정보를 바꿀 권한이 없어 저장하지 않았어요.";
  if (isApiError(caught, "EVENT_ENDED")) return "종료한 행사라 저장하지 않았어요.";
  if (isApiError(caught, "EVENT_ARCHIVED")) return "보관한 행사라 저장하지 않았어요.";
  return "저장하지 못했어요. 다시 시도해 주세요.";
}
