import { useQuery } from "@tanstack/react-query";
import { getParticipantFee } from "../../api/fees";
import { queryKeys } from "../../api/queryKeys";
import { useSessionGuard } from "./sessionGuard";
import { participantCardQuery } from "./updateTargets";

/** The 회비 read (DEC-132): one cache entry, reloaded only when `updates.fee` changes. */
export function useParticipantFeeQuery(eventId: string) {
  const query = useQuery({
    queryKey: queryKeys.participantFee(eventId),
    queryFn: ({ signal }) => getParticipantFee(signal),
    ...participantCardQuery,
  });
  useSessionGuard(query.error);
  return query;
}
