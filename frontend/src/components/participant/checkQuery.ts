import { useQuery } from "@tanstack/react-query";
import { getOwnCheck } from "../../api/attendanceCheck";
import { queryKeys } from "../../api/queryKeys";
import { useMemberId, withMember } from "./familyContext";

/** 참석 확인 of the member in context. It sits under the application's key, so a saved edit reads it again. */
export function useOwnCheckKey(eventId: string) {
  return withMember([...queryKeys.participantApplication(eventId), "check"], useMemberId());
}

export function useOwnCheck(eventId: string) {
  const memberId = useMemberId();
  return useQuery({
    queryKey: useOwnCheckKey(eventId),
    queryFn: ({ signal }) => getOwnCheck(signal, memberId),
    refetchOnMount: "always",
  });
}
