import { useQuery } from "@tanstack/react-query";
import { entryAddress, getEventEntry } from "../api/entry";
import { queryKeys } from "../api/queryKeys";

/**
 * The event's one short address `/e/{code}` (#555). Every screen that hands an operator the address
 * (주소·QR, 직접 추가한 참가자 안내, 공지 공유 문구) reads it here, so they all show the same one.
 */
export function useEntryAddress(eventId: string) {
  const entry = useQuery({
    queryKey: queryKeys.eventEntry(eventId),
    queryFn: ({ signal }) => getEventEntry(eventId, signal),
    enabled: eventId.length > 0,
    staleTime: Infinity,
  });
  return { entry, address: entry.data ? entryAddress(entry.data.code) : null };
}
