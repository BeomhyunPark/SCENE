import { enabledFeatures } from "../api/eventFeatures";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import type { EventDetail } from "../api/events";
import { ButtonLink } from "./ButtonLink";
import { Button } from "./Button";
import { sentenceLines } from "./sentenceLines";
import { EventInfoForm } from "./EventInfoForm";
import { EmergencyContactsForm } from "./EmergencyContactsForm";
import { EventScreen } from "./EventScreen";
import { OperatorShell } from "./OperatorShell";
import { useEventOwner } from "./useEventOwner";
import { PrivacyZone } from "./PrivacyZone";
import { PrivacyRetention } from "./PrivacyRetention";
import "./EventFlow.css";
import { RetryButton } from "./RetryButton";
import { EventStartButton } from "./EventStartButton";
import { activationBlockText, predictActivationBlock } from "./eventStart";
import { localDate } from "./participant/scheduleNow";
import { eventTimeZone } from "./eventTimeZone";

export function EventSettings() {
  const { eventId = "" } = useParams();
  return (
    <EventScreen eventId={eventId}>
      {(event, spaceName) => <SettingsBody event={event} spaceName={spaceName} />}
    </EventScreen>
  );
}

function SettingsBody({ event, spaceName }: { event: EventDetail; spaceName?: string }) {
  const navigate = useNavigate();
  const owner = useEventOwner(event.eventId);
  const status = event.lifecycleStatus;

  return (
    <OperatorShell
      title="행사 설정"
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${event.eventId}`}
      framed
    >
      <div className="event-flow">
        <EventInfoForm event={event} />
        <EmergencyContactsForm event={event} />
        {!owner.isPending && !owner.isError && owner.isOwner ? <PrivacyRetention eventId={event.eventId} /> : null}
        {owner.isPending ? <p className="event-flow__body">불러오는 중이에요.</p> : null}
        {owner.isError ? (
          <>
            <p className="event-flow__body">불러오지 못했어요.</p>
            <RetryButton onClick={() => owner.reload()}>
              다시 시도
            </RetryButton>
          </>
        ) : null}
        {!owner.isPending && !owner.isError && status === "ACTIVE" && owner.isOwner ? (
          <>
            <p className="event-flow__body">이 행사를 종료하면 종료 화면으로 바뀌어요.</p>
            <Button
              type="button"
              variant="danger-outline"
              size={40}
              onClick={() => navigate(`/events/${event.eventId}/end`, { state: { from: "settings" } })}
            >
              행사 종료
            </Button>
          </>
        ) : null}
        {!owner.isPending && !owner.isError && status === "ACTIVE" && !owner.isOwner ? (
          <p className="event-flow__body">행사 Owner만 종료할 수 있어요.</p>
        ) : null}
        {!owner.isPending && !owner.isError && status === "DRAFT" && owner.isOwner ? (
          <DraftControls event={event} />
        ) : null}
        {!owner.isPending && !owner.isError && status === "DRAFT" && !owner.isOwner ? (
          <p className="event-flow__body">행사 Owner만 운영을 시작·종료할 수 있어요.</p>
        ) : null}
        {!owner.isPending && !owner.isError && status === "ENDED" ? (
          <p className="event-flow__body">
            {sentenceLines(owner.isOwner ? "이미 종료한 행사예요." : "이미 종료한 행사예요. 행사 Owner만 다시 열 수 있어요.")}
          </p>
        ) : null}
        {!owner.isPending && !owner.isError && status === "ENDED" && owner.isOwner ? (
          <Button
            type="button"
            variant="secondary"
            size={40}
            onClick={() => navigate(`/events/${event.eventId}/reopen`, { state: { from: "settings" } })}
          >
            행사 다시 열기
          </Button>
        ) : null}
        {!owner.isPending && !owner.isError && status === "ARCHIVED" ? (
          <p className="event-flow__body">{sentenceLines("보관한 행사예요. 보기만 할 수 있어요.")}</p>
        ) : null}
        {(status === "ENDED" || status === "ARCHIVED") && enabledFeatures(event).has("wrapup") ? (
          <ButtonLink variant="secondary" size={40} to={`/events/${event.eventId}/retrospective`}>
            회고 보기
          </ButtonLink>
        ) : null}
        {!owner.isPending && !owner.isError && owner.isOwner && (status === "ENDED" || status === "ARCHIVED") ? (
          <PrivacyZone eventId={event.eventId} />
        ) : null}
      </div>
    </OperatorShell>
  );
}

/**
 * 준비 중, event Owner (DEC-111 §3·§4·§8): 행사 운영 시작 from the first event day, and 행사 종료. Before the
 * first day or without dates the start is off with one line; after the last day only 행사 종료 is left.
 */
function DraftControls({ event }: { event: EventDetail }) {
  const navigate = useNavigate();
  const [today] = useState(() => localDate(Date.now(), eventTimeZone(event)));
  const block = predictActivationBlock(event, today);
  return (
    <>
      {block?.reason === "AFTER_END_DATE" ? null : (
        <EventStartButton event={event} disabled={block !== null} errorClassName="event-flow__body" />
      )}
      {block ? <p className="event-flow__body">{sentenceLines(activationBlockText(block))}</p> : null}
      <Button
        type="button"
        variant="danger-outline"
        size={40}
        onClick={() => navigate(`/events/${event.eventId}/end`, { state: { from: "settings" } })}
      >
        행사 종료
      </Button>
    </>
  );
}
