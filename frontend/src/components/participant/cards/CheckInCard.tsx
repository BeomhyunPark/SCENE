import { ParticipantCheckIn } from "../../ParticipantCheckIn";
import { HomeCard } from "../HomeCard";
import { useParticipantFeed } from "../participantFeed";

/**
 * 도착 QR (§1): the existing participant QR as it is. Reloads on `updates.checkIn`; reads every second only
 * while the event is ACTIVE (DEC-111 §8), the only state the desk scans in.
 */
export function CheckInCard() {
  const { eventId, home } = useParticipantFeed();
  return (
    <HomeCard title="도착 QR">
      <ParticipantCheckIn eventId={eventId} watch={home?.event.status === "ACTIVE"} />
    </HomeCard>
  );
}
