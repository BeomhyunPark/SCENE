import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { isApiError } from "../api/errors";
import { enabledFeatures, setFeature, type EventFeature } from "../api/eventFeatures";
import type { EventDetail } from "../api/events";
import { queryKeys } from "../api/queryKeys";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { EVENT_FEATURE_CATALOG, featureLabel } from "./eventFeatureCatalog";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { ChoiceChips } from "./ChoiceChips";
import { sentenceLines } from "./sentenceLines";
import { useEventOwner } from "./useEventOwner";
import "./EventFeaturesPage.css";

/**
 * 기능 더하기 (#1006, Figma A02 310:25482), asked as yes/no questions (#1200): one question per feature.
 * 예 turns it on and leaves a link to it; 아니오 on a feature that is on asks first and only hides it, its data
 * stays (#1003). Only the event OWNER answers; other operators read. No lines explain the page.
 */
export function EventFeaturesPage() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <Body event={event} spaceName={spaceName} />}
    </EventScreen>
  );
}

type Feature = (typeof EVENT_FEATURE_CATALOG)[number];
type Answer = "yes" | "no";
const ANSWERS: { value: Answer; label: string }[] = [
  { value: "yes", label: "예" },
  { value: "no", label: "아니오" },
];

const declinedKey = (eventId: string) => `scene.features.declined.${eventId}`;

function readDeclined(eventId: string): Set<EventFeature> {
  try {
    const stored = JSON.parse(window.localStorage.getItem(declinedKey(eventId)) ?? "[]") as unknown;
    return new Set(Array.isArray(stored) ? (stored as EventFeature[]) : []);
  } catch {
    return new Set();
  }
}

function saveDeclined(eventId: string, keys: Set<EventFeature>) {
  try {
    window.localStorage.setItem(declinedKey(eventId), JSON.stringify([...keys]));
  } catch {
    // A private window may refuse storage: the answer then lasts until the page closes.
  }
}

function Body({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const eventHref = `/events/${eventId}`;
  const queryClient = useQueryClient();
  const owner = useEventOwner(eventId);
  const [pending, setPending] = useState<EventFeature | null>(null);
  const [error, setError] = useState("");
  const [confirmOff, setConfirmOff] = useState<Feature | null>(null);

  const archived = event.lifecycleStatus === "ARCHIVED";
  const canChange = owner.isOwner && !archived;

  async function change(feature: Feature, on: boolean) {
    setError("");
    setPending(feature.key);
    try {
      const { features } = await setFeature(eventId, feature.key, on);
      // The menu follows the event's features (#1005): it changes as soon as the answer comes back.
      queryClient.setQueryData<EventDetail>(queryKeys.event(eventId), (old) => (old ? { ...old, features } : old));
      void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
      if (!on) decline(feature.key);
    } catch (caught) {
      setError(failure(caught));
    } finally {
      setPending(null);
      setConfirmOff(null);
    }
  }

  // 아니오 answers live in this browser only: "off" alone cannot tell 아니오 from not asked yet.
  const [declined, setDeclined] = useState<Set<EventFeature>>(() => readDeclined(eventId));
  function decline(key: EventFeature) {
    const next = new Set(declined).add(key);
    setDeclined(next);
    saveDeclined(eventId, next);
  }

  const on = enabledFeatures(event);

  function answer(feature: Feature, yes: boolean) {
    if (yes) {
      if (declined.has(feature.key)) {
        const next = new Set(declined);
        next.delete(feature.key);
        setDeclined(next);
        saveDeclined(eventId, next);
      }
      if (!on.has(feature.key)) void change(feature, true);
      return;
    }
    if (on.has(feature.key)) setConfirmOff(feature);
    else decline(feature.key);
  }

  function row(feature: Feature) {
    const enabled = on.has(feature.key);
    const value: Answer | null = enabled ? "yes" : declined.has(feature.key) ? "no" : null;
    const questionId = `event-feature-${feature.key}`;
    return (
      <li key={feature.key} className={`event-features__row${enabled ? " event-features__row--on" : ""}`}>
        <p id={questionId} className="event-features__question">
          {feature.question}
        </p>
        <div className="event-features__answer">
          {canChange ? (
            <ChoiceChips<Answer>
              aria-labelledby={questionId}
              options={ANSWERS}
              value={value}
              onChange={(next) => {
                if (pending === null) answer(feature, next === "yes");
              }}
            />
          ) : (
            <span className="event-features__state">{enabled ? "예" : "아니오"}</span>
          )}
          {enabled ? (
            <Link className="event-features__open scene-press scene-press--text" to={`${eventHref}/${feature.path}`}>
              {featureLabel(feature.key)} 열기
            </Link>
          ) : null}
        </div>
      </li>
    );
  }

  return (
    <OperatorShell title="기능 더하기" spaceName={spaceName} eventName={event.name} eventHref={eventHref} framed>
      <div className="event-features">
        {!owner.isPending && !owner.isError && !owner.isOwner ? (
          <p className="event-features__note">행사 Owner만 기능을 켜고 끌 수 있어요.</p>
        ) : null}
        {archived && owner.isOwner ? <p className="event-features__note">보관된 행사는 기능을 바꿀 수 없어요.</p> : null}
        {error ? (
          <p className="event-features__alert" role="alert">
            {sentenceLines(error)}
          </p>
        ) : null}
        <ul className="event-features__questions" aria-label="기능 더하기 질문">
          {EVENT_FEATURE_CATALOG.map(row)}
        </ul>
      </div>
      {confirmOff ? (
        <ConfirmDialog
          title={`${featureLabel(confirmOff.key)}${josa(featureLabel(confirmOff.key).slice(-1))} 끌까요?`}
          dismiss="취소"
          dismissDisabled={pending !== null}
          onClose={() => setConfirmOff(null)}
          actions={
            <DialogAction variant="primary" disabled={pending !== null} onClick={() => void change(confirmOff, false)}>
              끄기
            </DialogAction>
          }
        >
          <p>{sentenceLines("메뉴와 참가자 화면에서 숨겨져요. 만든 내용은 그대로 남고, 다시 켜면 돌아와요.")}</p>
        </ConfirmDialog>
      ) : null}
    </OperatorShell>
  );
}

/** 을/를 after the last syllable: 를 after a vowel, 을 after a final consonant. */
function josa(syllable: string): string {
  const code = syllable.charCodeAt(0) - 0xac00;
  return code >= 0 && code % 28 === 0 ? "를" : "을";
}

function failure(caught: unknown): string {
  if (isApiError(caught, "FORBIDDEN")) return "행사 Owner만 기능을 켜고 끌 수 있어요.";
  if (isApiError(caught, "EVENT_ARCHIVED")) return "보관된 행사는 기능을 바꿀 수 없어요.";
  return "저장하지 못했어요. 다시 시도해 주세요.";
}
