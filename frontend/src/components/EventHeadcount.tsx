import { useCallback, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import type { EventDetail } from "../api/events";
import { operatorHeadcount } from "../api/headcounts";
import { queryKeys } from "../api/queryKeys";
import { BackLink } from "./BackLink";
import { EventScreen } from "./EventScreen";
import { Headcount } from "./Headcount";
import { OperatorShell } from "./OperatorShell";

/** 인원 확인 of one vehicle for an operator (DEC-176), opened from its card on 차량. Same marks as the 담당's phone. */
export function EventHeadcount() {
  const { eventId = "", rideId = "" } = useParams();
  return <EventScreen eventId={eventId}>{(event, spaceName) => <Body key={rideId} event={event} rideId={rideId} spaceName={spaceName} />}</EventScreen>;
}

function Body({ event, rideId, spaceName }: { event: EventDetail; rideId: string; spaceName?: string }) {
  const eventId = event.eventId;
  const source = useMemo(() => operatorHeadcount(eventId, rideId), [eventId, rideId]);
  const queryClient = useQueryClient();
  const onClosed = useCallback(() => void queryClient.invalidateQueries({ queryKey: queryKeys.rideHeadcounts(eventId) }), [queryClient, eventId]);
  return (
    <OperatorShell
      title="인원 확인"
      leading={<BackLink label="차량으로" to={`/events/${eventId}/rides`} />}
      spaceName={spaceName}
      eventName={event.name}
      eventHref={`/events/${eventId}`}
      framed
    >
      <div className="headcount-page">
        <Headcount
          source={source}
          onClosed={onClosed}
          queryKey={queryKeys.rideHeadcount(eventId, rideId)}
          titled
          missing="차량을 공개하면 인원을 확인할 수 있어요."
          head={(name, restart) => (
            <div className="headcount__head">
              <h2 className="headcount__title">{name ?? ""}</h2>
              {restart}
            </div>
          )}
        />
      </div>
    </OperatorShell>
  );
}
