import { useQuery } from "@tanstack/react-query";
import { getParticipantFee } from "../../api/fees";
import { queryKeys } from "../../api/queryKeys";
import { useSessionGuard } from "./sessionGuard";
import { participantCardQuery } from "./updateTargets";
import { useMemberId, withMember } from "./familyContext";

/** The 회비 read (DEC-132): one cache entry, reloaded only when `updates.fee` changes. */
export function useParticipantFeeQuery(eventId: string) {
  const memberId = useMemberId();
  const query = useQuery({
    queryKey: withMember(queryKeys.participantFee(eventId), memberId),
    queryFn: ({ signal }) => getParticipantFee(signal, memberId),
    ...participantCardQuery,
  });
  useSessionGuard(query.error);
  return query;
}
