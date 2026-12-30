import { useQuery } from "@tanstack/react-query";
import { getParticipantRides } from "../../api/participantRides";
import { queryKeys } from "../../api/queryKeys";
import { useSessionGuard } from "./sessionGuard";
import { participantCardQuery } from "./updateTargets";
import { LEADER_REFRESH_MS } from "./groupQuery";
import { useMemberId, withMember } from "./familyContext";

/** The 내 차량 read (DEC-118): one cache entry, reloaded only when `updates.rides` changes. */
export function useParticipantRidesQuery(eventId: string) {
  const memberId = useMemberId();
  const query = useQuery({
    queryKey: withMember(queryKeys.participantRides(eventId), memberId),
    queryFn: ({ signal }) => getParticipantRides(signal, memberId),
    ...participantCardQuery,
    // Someone who counts sees the others' marks on the button too (DEC-176).
    refetchInterval: (current) => (current.state.data?.myRides.some((ride) => ride.headcount) ? LEADER_REFRESH_MS : false),
    refetchIntervalInBackground: false,
  });
  useSessionGuard(query.error);
  return query;
}
