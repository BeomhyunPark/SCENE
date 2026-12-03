import { Navigate } from "react-router";
import { ParticipantFrame } from "../ParticipantFrame";
import { lastEvent } from "./offlineSnapshot";
import { participantPath } from "./participantTabs";

/**
 * `/participate/` — the start address of the home-screen icon (B6 #549). The manifest is the same for
 * every event, so it opens the event this phone opened last; without one, the person needs their
 * event's address.
 */
export function ParticipantResume() {
  const eventId = lastEvent();
  if (eventId) return <Navigate to={participantPath(eventId, "home")} replace />;
  return (
    <ParticipantFrame title="행사 주소로 들어와 주세요">
      <p className="participant-gate__body">신청할 때 받은 주소를 열어 주세요.</p>
    </ParticipantFrame>
  );
}
