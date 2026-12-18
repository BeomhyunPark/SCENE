import { useQueries, useQuery } from "@tanstack/react-query";
import { getParticipantRooms } from "../../api/participantRooms";
import { queryKeys } from "../../api/queryKeys";
import { useSessionGuard } from "./sessionGuard";
import { participantCardQuery } from "./updateTargets";
import { useFamily, useMemberId, withMember } from "./familyContext";
import { useParticipantFeed } from "./participantFeed";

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

/**
 * Every family member's 숙소 read (DEC-130 §5), under the same keys `EachMember` uses, so nothing is read
 * twice. The room table is the same for all of them; it comes back only for a member who has checked in
 * (DEC-110), so the 숙소 screen takes it from whichever member has it (참가숙소-16). Empty with one person.
 */
export function useFamilyRoomsQueries(eventId: string) {
  const family = useFamily();
  const { participantId } = useParticipantFeed();
  return useQueries({
    queries: family.map((member) => {
      const memberId = member.participantId === participantId ? null : member.participantId;
      return {
        queryKey: withMember(queryKeys.participantRooms(eventId), memberId),
        queryFn: ({ signal }: { signal: AbortSignal }) => getParticipantRooms(signal, memberId),
        ...participantCardQuery,
      };
    }),
  });
}
