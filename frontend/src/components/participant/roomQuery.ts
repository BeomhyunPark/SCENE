import { useQuery } from "@tanstack/react-query";
import { getParticipantRooms } from "../../api/participantRooms";
import { queryKeys } from "../../api/queryKeys";
import { useSessionGuard } from "./sessionGuard";
import { participantCardQuery } from "./updateTargets";
import { useMemberId, withMember } from "./familyContext";

/**
 * The 숙소 read shared by the home card and the 숙소 screen: one request, one cache entry under
 * `queryKeys.participantRooms(eventId)`. It reloads only when `updates.rooms` changes (`UPDATE_TARGETS`).
 */
export function useParticipantRoomsQuery(eventId: string) {
  const memberId = useMemberId();
  const query = useQuery({
    queryKey: withMember(queryKeys.participantRooms(eventId), memberId),
    queryFn: ({ signal }) => getParticipantRooms(signal, memberId),
    ...participantCardQuery,
  });
  useSessionGuard(query.error);
  return query;
}
