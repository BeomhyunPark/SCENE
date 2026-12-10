import { useQuery } from "@tanstack/react-query";
import { getParticipantRides } from "../../api/participantRides";
import { queryKeys } from "../../api/queryKeys";
import { useSessionGuard } from "./sessionGuard";
import { participantCardQuery } from "./updateTargets";

/** The 내 차량 read (DEC-113): one cache entry, reloaded only when `updates.rides` changes. */
export function useParticipantRidesQuery(eventId: string) {
  const query = useQuery({
    queryKey: queryKeys.participantRides(eventId),
    queryFn: ({ signal }) => getParticipantRides(signal),
    ...participantCardQuery,
  });
  useSessionGuard(query.error);
  return query;
}
