import { boardView, publish as publishGroups, seedAssignment, setPersonPhone } from "../groupStore";
import { assignRides, createRide, publishRides, readRideBoard, setRideLead } from "../rideBoardStore";
import { checkInCandidates } from "../participantStore";
import { seedDemoRoster } from "./demoRoster";
import { localEvent, localUsers } from "./seed";

/**
 * 인원 확인 (DEC-176) with everything published: 40 made-up people in four 조 of ten on 1호차, the first of each 조 its
 * 조장, and the last person the 담당. `sceneMock.headcount.seedBus()` for a click-through.
 */
export function seedBus(eventId: string = localEvent.eventId): { busId: string; leadId: string; leaderId: string; memberId: string; ids: string[] } {
  const owner = localUsers[0].userId;
  seedDemoRoster(40, eventId);
  const ids = checkInCandidates(eventId).map((item) => item.participantId);
  ids.forEach((id, index) => {
    const number = Math.floor(index / 10) + 1;
    seedAssignment(eventId, id, { groupId: `bus-group-${number}`, name: `${number}조`, leader: index % 10 === 0 });
    setPersonPhone(eventId, id, `010-9000-${String(1000 + index)}`);
  });
  const bus = createRide(eventId, owner, { name: "1호차", meetingPoint: "교회 앞 주차장", departureDay: 1, departureTime: "07:30", capacity: 45 }) as { ride: { rideId: string } };
  const busId = bus.ride.rideId;
  assignRides(eventId, owner, { changes: ids.map((participantId) => ({ participantId, fromRideId: null, toRideId: busId })) });
  const groups = publishGroups(eventId, owner, { expectedBoardVersion: boardView(eventId).boardVersion, confirmUnassigned: true, notify: false });
  const rides = publishRides(eventId, owner, { expectedBoardVersion: (readRideBoard(eventId, owner, new URL("http://mock/")) as { boardVersion: number }).boardVersion, confirmUnassigned: true, notify: false });
  if ("code" in groups || "code" in rides) throw new Error(JSON.stringify([groups, rides]));
  const leadId = ids[39];
  setRideLead(eventId, busId, owner, { participantId: leadId });
  return { busId, leadId, leaderId: ids[0], memberId: ids[1], ids };
}
