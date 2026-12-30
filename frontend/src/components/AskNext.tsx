import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getEvent } from "../api/events";
import type { NextStep } from "../api/nextSteps";
import { queryKeys } from "../api/queryKeys";
import { eventTimeZone } from "./eventTimeZone";
import { useSay } from "./eventWordsContext";
import { NextStepButton } from "./NextStepButton";
import { NEXT_STEP_COPY, OFF_TEXT } from "./nextStepCopy";
import { localDate } from "./participant/scheduleNow";
import { sentenceLines } from "./sentenceLines";
import { useOpenNextStep } from "./useOpenNextStep";

/** 지금 할 일 in the AI's order, each with its reason, in AI에게 묻기 (DEC-122 §4, DEC-193). */
export function AskNext({ eventId, steps, onGo }: { eventId: string; steps: NextStep[]; onGo?: () => void }) {
  const t = useSay();
  const event = useQuery({ queryKey: queryKeys.event(eventId), queryFn: () => getEvent(eventId) }).data;
  const [now] = useState(() => Date.now());
  const { opening, failure, open } = useOpenNextStep(event, onGo);
  if (!event) return null;
  const today = localDate(now, eventTimeZone(event));
  return (
    <ol className="ask-turn__card ask-turn__rows">
      {steps.map((step) => {
        const words = (step.feature ? OFF_TEXT[step.action] : undefined) ?? NEXT_STEP_COPY[step.action].text;
        return (
          <li key={step.action} className="ask-turn__step">
            <p>
              {t(words(step.count, { today, startDate: event.startDate, place: event.place }))}
              {step.reason ? <small>{step.reason}</small> : null}
            </p>
            <NextStepButton event={event} step={step} variant="secondary" opening={opening} onOpen={open} errorClassName="ask-turn__failure" />
          </li>
        );
      })}
      {failure ? (
        <li className="ask-turn__failure" role="alert">
          {sentenceLines(failure)}
        </li>
      ) : null}
    </ol>
  );
}
