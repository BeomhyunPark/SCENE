import { useCallback, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router";
import { participantHeadcount } from "../../api/headcounts";
import { queryKeys } from "../../api/queryKeys";
import { isApiError } from "../../api/errors";
import { BackLink } from "../BackLink";
import { useSay } from "../eventWordsContext";
import { Headcount } from "../Headcount";
import { useParticipantFeed } from "./participantFeed";
import { participantPath } from "./participantTabs";

/**
 * 인원 확인 on a participant's phone (DEC-176): `rides/{rideId}/headcount` from the home 내 차량 card for the 담당 and the
 * 조장 in it, `group/headcount` from 내 조 for the 조장. `?for=` is the family member it was opened for (DEC-130). The names
 * are not kept on the phone.
 */
export function HeadcountScreen({ of }: { of: "ride" | "group" }) {
  const t = useSay();
  const { eventId, sessionLost } = useParticipantFeed();
  const { rideId = "" } = useParams();
  const [search] = useSearchParams();
  const memberId = search.get("for");
  const target = of === "ride" ? rideId : null;
  const source = useMemo(() => participantHeadcount(target, memberId), [target, memberId]);
  // Opened from the middle of a long card list: start with the numbers in view.
  useEffect(() => {
    document.documentElement.scrollTo?.({ top: 0, behavior: "instant" });
  }, []);
  const queryClient = useQueryClient();
  // The button that opened this shows the numbers, so it reads them again on the way back.
  const onClosed = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: of === "ride" ? queryKeys.participantRides(eventId) : queryKeys.participantGroup(eventId) }),
    [queryClient, eventId, of],
  );
  const onError = useCallback(
    (error: unknown) => {
      if (isApiError(error, "AUTHENTICATION_REQUIRED")) sessionLost();
    },
    [sessionLost],
  );
  return (
    <div className="participant-tab">
      <Headcount
        key={`${target}-${memberId}`}
        source={source}
        queryKey={queryKeys.participantHeadcount(eventId, target ?? "group", memberId)}
        titled={of === "ride"}
        missing={of === "ride" ? "이 차량의 인원 확인을 맡고 있지 않아요." : t`조장에게만 열려요.`}
        onError={onError}
        onClosed={onClosed}
        head={(name, restart) => (
          <div className="participant-tab__head">
            <BackLink
              className="participant-tab__back"
              label={of === "ride" ? "홈으로" : t`내 조`}
              to={participantPath(eventId, of === "ride" ? "home" : "group")}
            />
            <h1 className="participant-tab__title">{name ? `${name} 인원 확인` : "인원 확인"}</h1>
            {restart}
          </div>
        )}
      />
    </div>
  );
}
