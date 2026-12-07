import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useParams } from "react-router";
import { resolveEntry } from "../api/entry";
import { isApiError } from "../api/errors";
import { getParticipantMe } from "../api/participant";
import { reloadQuery } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import { RetryButton } from "./RetryButton";
import { ParticipantFrame } from "./ParticipantFrame";
import { entryEvent, rememberEntry } from "./participant/offlineSnapshot";

/**
 * The event's one short address `/e/{code}` (#555), the one operators share. Someone already
 * signed in to this event goes to their home; while applications are open everyone else gets the
 * apply form (it links to sign-in for those who applied); otherwise the sign-in. With no connection
 * (#669) a code this phone resolved before goes to that event's address, where the saved home opens.
 */
export function EntryRedirect() {
  const { code = "" } = useParams();
  const entry = useQuery({
    queryKey: queryKeys.publicEntry(code),
    queryFn: ({ signal }) => resolveEntry(code, signal),
    retry: false,
  });
  const eventId = entry.data?.eventId ?? "";
  const me = useQuery({
    queryKey: queryKeys.participantMe(eventId),
    queryFn: ({ signal }) => getParticipantMe(signal),
    enabled: eventId.length > 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (eventId) rememberEntry(code, eventId);
  }, [code, eventId]);

  if (entry.isError) {
    const saved = unreachable(entry.error) ? entryEvent(code) : null;
    if (saved) return <Navigate replace to={`/participate/${saved}`} />;
    if (isApiError(entry.error, "RESOURCE_NOT_FOUND")) {
      return (
        <ParticipantFrame title="주소를 찾을 수 없어요">
          <p className="participant-gate__body">받은 주소를 다시 확인해 주세요.</p>
        </ParticipantFrame>
      );
    }
    return (
      <ParticipantFrame title="열지 못했어요">
        <p className="participant-gate__body">
          {isApiError(entry.error, "RATE_LIMITED") ? "잠시 후 다시 시도해 주세요." : "불러오지 못했어요."}
        </p>
        <RetryButton onClick={() => reloadQuery(entry)}>다시 시도</RetryButton>
      </ParticipantFrame>
    );
  }
  if (entry.isPending || me.isPending) {
    return (
      <ParticipantFrame title="들어가는 중이에요">
        <p className="participant-gate__body">불러오는 중이에요.</p>
      </ParticipantFrame>
    );
  }
  const { formId } = entry.data;
  if (me.isSuccess && me.data.eventId === eventId) return <Navigate replace to={`/participate/${eventId}`} />;
  if (formId) return <Navigate replace to={`/apply/${eventId}/${formId}`} state={{ entryCode: code }} />;
  return <Navigate replace to={`/participate/${eventId}`} />;
}

function unreachable(error: unknown): boolean {
  return isApiError(error) && (error.status === 0 || error.status >= 500);
}
