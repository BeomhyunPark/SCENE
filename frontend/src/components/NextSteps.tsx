import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { EventDetail } from "../api/events";
import { getNextSteps } from "../api/nextSteps";
import { queryKeys } from "../api/queryKeys";
import { eventTimeZone } from "./eventTimeZone";
import { useSay } from "./eventWordsContext";
import { NextStepButton } from "./NextStepButton";
import { NEXT_STEP_COPY, OFF_TEXT } from "./nextStepCopy";
import { localDate } from "./participant/scheduleNow";
import { sentenceLines } from "./sentenceLines";
import { useOpenNextStep } from "./useOpenNextStep";
import "./NextSteps.css";

/**
 * 지금 할 일 (DEC-122, #1077): the wide card under the event home's counts (Figma 46:18316). The server's rules pick up to three things to do
 * now; each line is one sentence with its number and one button to the screen that does it. A step in a
 * feature that is off (only ever sent to the event Owner) turns that feature on with the press and then
 * opens it, like 기능 더하기 does: the operator never has to know there was a feature to turn on.
 *
 * With nothing to do there is no card (DEC-025: not "미완료"). The AI's order of the same steps is an answer of
 * AI에게 묻기 (DEC-193).
 */
export function NextSteps({ event }: { event: EventDetail }) {
  const t = useSay();
  const eventId = event.eventId;
  const [today] = useState(() => localDate(Date.now(), eventTimeZone(event)));
  const rules = useQuery({
    // The status in the key: 행사 운영 시작 here (or anywhere) reads the new state's steps.
    queryKey: [...queryKeys.nextSteps(eventId), event.lifecycleStatus],
    queryFn: ({ signal }) => getNextSteps(eventId, signal),
    retry: false,
  });
  const { opening, failure, open } = useOpenNextStep(event);

  const steps = rules.data?.steps ?? [];
  if (steps.length === 0) return null;
  return (
    <section className="next-steps" aria-labelledby="next-steps-title">
      <h2 id="next-steps-title" className="next-steps__title">
        지금 할 일
      </h2>
      <ol className="next-steps__list">
        {steps.map((step, index) => {
          const words = (step.feature ? OFF_TEXT[step.action] : undefined) ?? NEXT_STEP_COPY[step.action].text;
          return (
            <li key={step.action} className="next-steps__row">
              <p className="next-steps__text">{t(words(step.count, { today, startDate: event.startDate, place: event.place }))}</p>
              <div className="next-steps__action">
                <NextStepButton
                  event={event}
                  step={step}
                  variant={index === 0 ? "primary" : "secondary"}
                  opening={opening}
                  onOpen={open}
                  errorClassName="next-steps__error"
                />
              </div>
            </li>
          );
        })}
      </ol>
      {failure ? (
        <p className="next-steps__error" role="alert">
          {sentenceLines(failure)}
        </p>
      ) : null}
    </section>
  );
}
