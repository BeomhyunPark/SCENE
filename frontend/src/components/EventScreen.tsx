import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { EventDetail } from "../api/events";
import { isApiError } from "../api/errors";
import { getEvent } from "../api/events";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { useCurrentSpace } from "../api/useCurrentSpace";
import { ButtonLink } from "./ButtonLink";
import { OperatorShell } from "./OperatorShell";
import { OperatorStatus } from "./RequireOperator";
import { RetryButton } from "./RetryButton";
import { eventWords } from "../api/eventWords";
import { EventWordsProvider } from "./EventWordsProvider";

function useOperatorEvent(eventId: string) {
  return useQuery({
    queryKey: queryKeys.event(eventId),
    queryFn: () => getEvent(eventId),
    enabled: eventId.length > 0,
  });
}

export function EventScreen({
  eventId,
  children,
}: {
  eventId: string;
  children: (event: EventDetail, spaceName?: string) => ReactNode;
}) {
  const spaces = useCurrentSpace();
  const event = useOperatorEvent(eventId);
  // The event's own organization (#387): an event-only collaborator has no space list, and a
  // member may operate an event in another organization than the first one in the list.
  const spaceName = event.data?.spaceName ?? spaces.space?.name;

  if (event.isPending) {
    return <OperatorStatus busy message="불러오는 중이에요." spaceName={spaceName} />;
  }
  if (isApiError(event.error, "RESOURCE_NOT_FOUND")) {
    return (
      <OperatorShell title="행사" spaceName={spaceName}>
        <div className="operator-status">
          <p role="status">행사를 찾을 수 없어요</p>
          <ButtonLink variant="primary" size={40} to="/events">
            행사 목록
          </ButtonLink>
        </div>
      </OperatorShell>
    );
  }
  if (isApiError(event.error) && event.error.status === 403) {
    return (
      <OperatorShell title="행사" spaceName={spaceName}>
        <p className="operator-status" role="status">
          이 행사를 볼 수 없어요
        </p>
      </OperatorShell>
    );
  }
  // #1024: keep the screen on a failed background refetch; 403/404 above still win.
  if (!event.data) {
    return (
      <OperatorStatus
        message="불러오지 못했어요."
        spaceName={spaceName}
        action={
          <RetryButton onClick={() => reloadQuery(event)}>
            다시 시도
          </RetryButton>
        }
      />
    );
  }
  // #1302: every screen of the event says the event's own 또래·집회·조.
  return <EventWordsProvider words={eventWords(event.data.words, event.data.features?.includes("groups"))}>{children(event.data, spaceName)}</EventWordsProvider>;
}
