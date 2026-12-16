import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { isApiError } from "../api/errors";
import { enabledFeatures, recommendedFeatures, setFeature, type EventFeature } from "../api/eventFeatures";
import { eventTypeLabel } from "../api/eventTypes";
import type { EventDetail } from "../api/events";
import { queryKeys } from "../api/queryKeys";
import { ConfirmDialog, DialogAction } from "./ConfirmDialog";
import { EVENT_FEATURE_CATALOG, featureLabel } from "./eventFeatureCatalog";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { Switch } from "./Switch";
import { Button } from "./Button";
import { sentenceLines } from "./sentenceLines";
import { useEventOwner } from "./useEventOwner";
import "./EventFeaturesPage.css";

/**
 * 기능 더하기 (#1006, once 다른 기능 시작 #266, Figma A02 310:25482): an event starts with its skeleton
 * menus and the event OWNER turns on what it needs. Turning on opens the feature; turning off asks first and
 * only hides it, its data stays (#1003). Other operators read. A new event starts with every feature off;
 * the features its type usually needs come first, marked 추천, and can be turned on together (#1007).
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

function Body({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const eventId = event.eventId;
  const eventHref = `/events/${eventId}`;
  const navigate = useNavigate();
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
      if (on) navigate(`${eventHref}/${feature.path}`);
    } catch (caught) {
      setError(failure(caught));
    } finally {
      setPending(null);
      setConfirmOff(null);
    }
  }

  async function turnOnAll(keys: readonly EventFeature[]) {
    setError("");
    try {
      for (const key of keys) {
        setPending(key);
        const { features } = await setFeature(eventId, key, true);
        queryClient.setQueryData<EventDetail>(queryKeys.event(eventId), (old) => (old ? { ...old, features } : old));
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.event(eventId) });
    } catch (caught) {
      setError(failure(caught));
    } finally {
      setPending(null);
    }
  }

  const on = enabledFeatures(event);
  const recommended = new Set(recommendedFeatures(event.eventType, event));
  const using = EVENT_FEATURE_CATALOG.filter((feature) => on.has(feature.key));
  const suggested = EVENT_FEATURE_CATALOG.filter((feature) => !on.has(feature.key) && recommended.has(feature.key));
  const more = EVENT_FEATURE_CATALOG.filter((feature) => !on.has(feature.key) && !recommended.has(feature.key));
  const typeLabel = eventTypeLabel(event.eventType);

  function card(feature: Feature) {
    const enabled = on.has(feature.key);
    const titleId = `event-feature-${feature.key}`;
    return (
      <li key={feature.key} className={`event-features__card${enabled ? " event-features__card--on" : ""}`}>
        <div className="event-features__copy">
          {!enabled && recommended.has(feature.key) ? <span className="event-features__tag">추천</span> : null}
          <h3 id={titleId} className="event-features__name">
            {featureLabel(feature.key)}
          </h3>
          <p className="event-features__does">{feature.does}</p>
          <p className="event-features__participants">{feature.participants}</p>
        </div>
        <div className="event-features__side">
          {canChange ? (
            <Switch
              aria-labelledby={titleId}
              checked={enabled}
              pending={pending === feature.key}
              disabled={pending !== null && pending !== feature.key}
              onChange={(next) => (next ? void change(feature, true) : setConfirmOff(feature))}
            />
          ) : (
            <span className="event-features__state">{enabled ? "켜짐" : "꺼짐"}</span>
          )}
          {enabled ? (
            <Link className="event-features__open scene-press scene-press--text" to={`${eventHref}/${feature.path}`}>
              열기
            </Link>
          ) : null}
        </div>
      </li>
    );
  }

  return (
    <OperatorShell title="기능 추가" spaceName={spaceName} eventName={event.name} eventHref={eventHref} framed>
      <div className="event-features">
        <section className="event-features__intro">
          <h2>필요한 기능만 켜서 쓰세요</h2>
          <p>{sentenceLines("켜면 메뉴에 바로 생겨요. 꺼도 만든 내용은 지워지지 않고, 다시 켜면 그대로 돌아와요.")}</p>
        </section>
        {!owner.isPending && !owner.isError && !owner.isOwner ? (
          <p className="event-features__note">행사 Owner만 기능을 켜고 끌 수 있어요.</p>
        ) : null}
        {archived && owner.isOwner ? <p className="event-features__note">보관된 행사는 기능을 바꿀 수 없어요.</p> : null}
        {error ? (
          <p className="event-features__alert" role="alert">
            {sentenceLines(error)}
          </p>
        ) : null}
        <>
            <section className="event-features__group" aria-labelledby="event-features-using">
              <h2 id="event-features-using" className="event-features__group-title">
                쓰고 있는 기능
              </h2>
              {using.length > 0 ? (
                <ul className="event-features__list">{using.map(card)}</ul>
              ) : (
                <p className="event-features__empty">{sentenceLines("기본 메뉴만으로 운영하고 있어요. 필요할 때 아래에서 켜세요.")}</p>
              )}
            </section>
            {suggested.length > 0 ? (
              <section className="event-features__group" aria-labelledby="event-features-suggested">
                <div className="event-features__group-head">
                  <div>
                    <h2 id="event-features-suggested" className="event-features__group-title">
                      {typeLabel ? `${typeLabel}에 추천해요` : "추천 기능"}
                    </h2>
                    <p className="event-features__group-note">{sentenceLines("이런 행사에서 많이 켜는 기능이에요. 필요한 것만 골라 켜세요.")}</p>
                  </div>
                  {canChange && suggested.length > 1 ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size={40}
                      disabled={pending !== null}
                      onClick={() => void turnOnAll(suggested.map((feature) => feature.key))}
                    >
                      추천 기능 모두 켜기
                    </Button>
                  ) : null}
                </div>
                <ul className="event-features__list">{suggested.map(card)}</ul>
              </section>
            ) : null}
            {more.length > 0 ? (
              <section className="event-features__group" aria-labelledby="event-features-more">
                <h2 id="event-features-more" className="event-features__group-title">
                  {suggested.length > 0 ? "그 밖의 기능" : "추가할 수 있는 기능"}
                </h2>
                <ul className="event-features__list">{more.map(card)}</ul>
              </section>
            ) : null}
        </>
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
