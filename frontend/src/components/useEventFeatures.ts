import { useQuery } from "@tanstack/react-query";
import { enabledFeatures, type EventFeature } from "../api/eventFeatures";
import { getEvent } from "../api/events";
import { queryKeys } from "../api/queryKeys";

/** The features this event has on, read from the event the screen has already cached. */
export function useEventFeatures(eventId: string): ReadonlySet<EventFeature> {
  const event = useQuery({ queryKey: queryKeys.event(eventId), queryFn: () => getEvent(eventId) });
  return enabledFeatures(event.data);
}
