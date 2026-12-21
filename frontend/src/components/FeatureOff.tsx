import { useState } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { FEATURE_LABEL, turnOnFeature, type EventFeature } from "../api/eventFeatures";
import type { EventDetail } from "../api/events";
import { queryKeys } from "../api/queryKeys";
import { Button } from "./Button";
import { sentenceLines } from "./sentenceLines";
import { useEventOwner } from "./useEventOwner";
import "./MenuPending.css";
import { useSay } from "./eventWordsContext";

/**
 * A feature that is off, reached by a typed or saved address (#1005). Its data is kept, so the event
 * Owner can turn it on right here and the page comes back as it was; other operators are told who can.
 */
export function FeatureOff({ eventId, feature }: { eventId: string; feature: EventFeature }) {
  const t = useSay();
  const owner = useEventOwner(eventId);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const label = t(FEATURE_LABEL[feature]);

  async function turnOn() {
    setBusy(true);
    setFailed(false);
    try {
      const { features } = await turnOnFeature(eventId, feature);
      queryClient.setQueryData<EventDetail>(queryKeys.event(eventId), (event) => (event ? { ...event, features } : event));
      await queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="menu-pending">
      <section className="menu-pending__card">
        <h2 className="menu-pending__title">{label} 기능은 꺼져 있어요</h2>
        <p className="menu-pending__body">
          {owner.isOwner ? "켜면 전에 입력한 내용이 그대로 돌아와요." : "행사 Owner가 켤 수 있어요."}
        </p>
        {owner.isOwner ? (
          <Button variant="primary" size={40} onClick={turnOn} loading={busy}>
            켜기
          </Button>
        ) : null}
        {failed ? <p className="menu-pending__body" role="alert">{sentenceLines("켜지 못했어요. 다시 시도해 주세요.")}</p> : null}
        <Link className="menu-pending__link scene-press scene-press--text" to={`/events/${eventId}`}>
          행사로 돌아가기
        </Link>
      </section>
    </div>
  );
}
