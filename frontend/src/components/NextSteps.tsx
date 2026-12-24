import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { isApiError } from "../api/errors";
import { setFeature } from "../api/eventFeatures";
import type { EventDetail } from "../api/events";
import { askNextSteps, getNextSteps, type NextStep } from "../api/nextSteps";
import { queryKeys } from "../api/queryKeys";
import { AiButton } from "./AiButton";
import { AiCreditLine } from "./AiCreditLine";
import { AI_CREDITS_EXHAUSTED_TEXT, useRefreshAiCredits } from "./aiCredits";
import { Button } from "./Button";
import { EventStartButton } from "./EventStartButton";
import { AddressButton } from "./ParticipantAddress";
import { NEXT_STEP_COPY, OFF_TEXT, START_BUTTON } from "./nextStepCopy";
import { localDate } from "./participant/scheduleNow";
import { eventTimeZone } from "./eventTimeZone";
import { sentenceLines } from "./sentenceLines";
import "./NextSteps.css";
import { useSay } from "./eventWordsContext";

/**
 * 지금 할 일 (DEC-122, #1077): the wide card under the event home's counts (Figma 46:18316). The server's rules pick up to three things to do
 * now; each line is one sentence with its number and one button to the screen that does it. A step in a
 * feature that is off (only ever sent to the event Owner) turns that feature on with the press and then
 * opens it, like 기능 더하기 does: the operator never has to know there was a feature to turn on.
 *
 * "AI에게 물어보기" is the only AI call, made on the press alone (사용자 결정 2026-12-11): its order and one
 * reason a line replace the rules' list in the same card. When it fails the rules' list stays. With no
 * AI key on the server there is no button. With nothing to do there is no card (DEC-025: not "미완료").
 */
const ASK_OWNER_ONLY = "행사 Owner만 물어볼 수 있어요.";

export function NextSteps({ event }: { event: EventDetail }) {
  const t = useSay();
  const eventId = event.eventId;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const refreshCredits = useRefreshAiCredits(eventId);
  const [today] = useState(() => localDate(Date.now(), eventTimeZone(event)));
  const rules = useQuery({
    // The status in the key: 행사 운영 시작 here (or anywhere) reads the new state's steps.
    queryKey: [...queryKeys.nextSteps(eventId), event.lifecycleStatus],
    queryFn: ({ signal }) => getNextSteps(eventId, signal),
    retry: false,
  });
  const [asked, setAsked] = useState<NextStep[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [askFailure, setAskFailure] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [openFailure, setOpenFailure] = useState<string | null>(null);

  const steps = asked ?? rules.data?.steps ?? [];
  if (steps.length === 0) return null;
  // Only the event Owner asks (사용자 결정 2026-12-11): the server's askAllowed, never worked out here.
  const mayAsk = rules.data?.askAllowed === true;

  async function open(step: NextStep) {
    const path = NEXT_STEP_COPY[step.action].path;
    if (path === null) return;
    setOpenFailure(null);
    if (step.feature) {
      setOpening(step.action);
      try {
        const { features } = await setFeature(eventId, step.feature, true);
        // Same as 기능 더하기: the menu follows the answer at once (#1005).
        queryClient.setQueryData<EventDetail>(queryKeys.event(eventId), (old) => (old ? { ...old, features } : old));
        void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
      } catch (caught) {
        setOpenFailure(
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
    // 행사 종료 opens its confirmation itself; the screen sends anyone without this mark to the settings.
    navigate(`/events/${eventId}/${path}`, path === "end" ? { state: { from: "settings" } } : undefined);
  }

  async function ask() {
    setAsking(true);
    setAskFailure(null);
    try {
      setAsked(await askNextSteps(eventId));
    } catch (caught) {
      setAskFailure(
        isApiError(caught, "FORBIDDEN")
          ? ASK_OWNER_ONLY
          : isApiError(caught, "AI_CREDITS_EXHAUSTED")
          ? AI_CREDITS_EXHAUSTED_TEXT
          : isApiError(caught, "AI_DAILY_LIMIT")
            ? "오늘은 더 물어볼 수 없어요."
            : "AI 답을 받지 못했어요.",
      );
    } finally {
      setAsking(false);
      refreshCredits();
    }
  }

  return (
    <section className="next-steps" aria-labelledby="next-steps-title">
      <h2 id="next-steps-title" className="next-steps__title">
        지금 할 일
      </h2>
      <ol className="next-steps__list">
        {steps.map((step, index) => {
          const copy = NEXT_STEP_COPY[step.action];
          const words = (step.feature ? OFF_TEXT[step.action] : undefined) ?? copy.text;
          const text = t(words(step.count, { today, startDate: event.startDate, place: event.place }));
          const variant = index === 0 ? "primary" : "secondary";
          return (
            <li key={step.action} className="next-steps__row">
              <div className="next-steps__copy">
                <p className="next-steps__text">{text}</p>
                {step.reason ? <p className="next-steps__reason">{step.reason}</p> : null}
              </div>
              <div className="next-steps__action">
                {step.action === "START_EVENT" ? (
                  <EventStartButton event={event} size={32} errorClassName="next-steps__error" />
                ) : step.action === "SHARE_ADDRESS" ? (
                  <AddressButton eventId={eventId} variant={variant} size={32} />
                ) : (
                  <Button
                    type="button"
                    variant={variant}
                    size={32}
                    loading={opening === step.action}
                    disabled={opening !== null}
                    onClick={() => void open(step)}
                  >
                    {t(step.feature ? START_BUTTON[step.feature] : copy.button)}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {openFailure ? (
        <p className="next-steps__error" role="alert">
          {sentenceLines(openFailure)}
        </p>
      ) : null}
      {/* 팀 (#1273): a team STAFF only hears about their team's tasks, so the AI ask stays off. */}
      {rules.data?.askAvailable && !event.myTeamId ? (
        <div className="next-steps__ask">
          <AiButton
            type="button"
            variant="secondary"
            size={32}
            loading={asking}
            disabled={asking || !mayAsk}
            aria-describedby={mayAsk ? undefined : "next-steps-ask-owner"}
            onClick={() => void ask()}
          >
            AI에게 물어보기
          </AiButton>
          {mayAsk ? (
            <AiCreditLine eventId={eventId} />
          ) : (
            <p id="next-steps-ask-owner" className="next-steps__note">
              {ASK_OWNER_ONLY}
            </p>
          )}
          {askFailure ? (
            <p className="next-steps__error" role="alert">
              {askFailure}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
