import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { isApiError } from "../api/errors";
import { setFeature } from "../api/eventFeatures";
import type { EventDetail } from "../api/events";
import type { NextStep } from "../api/nextSteps";
import { queryKeys } from "../api/queryKeys";
import { NEXT_STEP_COPY } from "./nextStepCopy";

/**
 * The press on a 지금 할 일 line (DEC-122), on the home and in AI에게 묻기 (DEC-193): the step's screen opens. A step in
 * a feature that is off (only ever sent to the event Owner) turns that feature on first, like 기능 더하기 does.
 */
export function useOpenNextStep(event: EventDetail | undefined, onGo?: () => void) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [opening, setOpening] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  async function open(step: NextStep) {
    const path = NEXT_STEP_COPY[step.action].path;
    if (path === null || !event) return;
    const { eventId } = event;
    setFailure(null);
    if (step.feature) {
      setOpening(step.action);
      try {
        const { features } = await setFeature(eventId, step.feature, true);
        // Same as 기능 더하기: the menu follows the answer at once (#1005).
        queryClient.setQueryData<EventDetail>(queryKeys.event(eventId), (old) => (old ? { ...old, features } : old));
        void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
      } catch (caught) {
        setFailure(
          isApiError(caught, "FORBIDDEN")
            ? "행사 Owner만 시작할 수 있어요."
            : isApiError(caught, "EVENT_ARCHIVED")
              ? "보관한 행사는 바꿀 수 없어요."
              : "열지 못했어요. 다시 시도해 주세요.",
        );
        return;
      } finally {
        setOpening(null);
      }
    }
    onGo?.();
    // 행사 종료 opens its confirmation itself; the screen sends anyone without this mark to the settings.
    void navigate(`/events/${eventId}/${path}`, path === "end" ? { state: { from: "settings" } } : undefined);
  }

  return { opening, failure, open };
}
