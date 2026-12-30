import { readContact, readParticipantGroup, readGroupMember, roomBoardPeople, publishedGroupList } from "./groupStore";
import { countableRides, rideGate, type RideFailure } from "./rideBoardStore";

/**
 * Shaped like ParticipantHeadcountController and HeadcountController (DEC-176, api.md "인원 확인"). Marks are per target
 * (a ride or a group) and shared by everyone who counts it. The 6 hour round and 귀가 are the server's; not here.
 */
let marks = new Map<string, Set<string>>();

export function resetHeadcountStore(): void {
  marks = new Map();
}

const NOT_FOUND: RideFailure = { status: 404, code: "RESOURCE_NOT_FOUND" };

/** What one reader counts: the target's marks and only the people they may see. */
type Scope = { target: string; name: string; ids: string[] };

const marksOf = (target: string) => {
  let set = marks.get(target);
  if (!set) marks.set(target, (set = new Set()));
  return set;
};

function rideScope(eventId: string, participantId: string, rideId: string): Scope | null {
  const ride = countableRides(eventId).find((item) => item.rideId === rideId);
  if (!ride?.memberIds.includes(participantId)) return null;
  if (ride.lead === participantId) return { target: rideId, name: ride.name, ids: ride.memberIds };
  const mine = groupScope(eventId, participantId);
  if (!mine) return null;
  return { target: rideId, name: ride.name, ids: ride.memberIds.filter((id) => mine.ids.includes(id)) };
}

function groupScope(eventId: string, participantId: string): Scope | null {
  const view = readParticipantGroup(eventId, participantId);
  if (!view.leaderView || !view.group) return null;
  const groupId = roomBoardPeople(eventId).find((person) => person.participantId === participantId)?.group?.groupId;
  return groupId ? { target: groupId, name: view.group.name, ids: view.leaderView.members.map((member) => member.participantId) } : null;
}

export function participantScope(eventId: string, participantId: string, rideId: string | null): Scope | null {
  return rideId === null ? groupScope(eventId, participantId) : rideScope(eventId, participantId, rideId);
}

export function operatorScope(eventId: string, actorId: string, rideId: string, writing: boolean): Scope | RideFailure {
  const gate = rideGate(eventId, actorId, writing);
  if (gate) return gate;
  const ride = countableRides(eventId).find((item) => item.rideId === rideId);
  return ride ? { target: rideId, name: ride.name, ids: ride.memberIds } : NOT_FOUND;
}

export function countOf(scope: Scope) {
  const here = marksOf(scope.target);
  return { present: scope.ids.filter((id) => here.has(id)).length, total: scope.ids.length };
}

export function rideCounts(eventId: string, actorId: string) {
  return (
    rideGate(eventId, actorId, false) ??
    countableRides(eventId).map((ride) => ({ rideId: ride.rideId, ...countOf({ target: ride.rideId, name: ride.name, ids: ride.memberIds }) }))
  );
}

export function headcountView(eventId: string, scope: Scope, group = false) {
  const here = marksOf(scope.target);
  const people = roomBoardPeople(eventId).filter((person) => scope.ids.includes(person.participantId));
  const order = [...publishedGroupList(eventId).map((item) => ({ id: item.groupId as string | null, name: item.name as string | null })), { id: null, name: null }];
  const arrived = new Map(
    group ? (readParticipantGroupMembers(eventId, scope) ?? []).map((member) => [member.participantId, member.checkIn.checkedIn]) : [],
  );
  const started = [...arrived.values()].some(Boolean);
  return {
    name: scope.name,
    ...countOf(scope),
    sections: order.flatMap(({ id, name }) => {
      const members = people
        .filter((person) => (person.group?.groupId ?? null) === id)
        .map((person) => ({
          participantId: person.participantId,
          name: person.name,
          cohort: person.cohort,
          present: here.has(person.participantId),
          notArrived: started && arrived.get(person.participantId) === false,
        }));
      return members.length > 0 ? [{ name, members }] : [];
    }),
  };
}

function readParticipantGroupMembers(eventId: string, scope: Scope) {
  for (const id of scope.ids) {
    const members = readParticipantGroup(eventId, id).leaderView?.members;
    if (members) return members;
  }
  return null;
}

export function mark(scope: Scope, participantId: string, present: unknown): RideFailure | null {
  if (typeof present !== "boolean") return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: "present" }] };
  if (!scope.ids.includes(participantId)) return NOT_FOUND;
  const here = marksOf(scope.target);
  if (present) here.add(participantId);
  else here.delete(participantId);
  return null;
}

export function restart(scope: Scope): void {
  const here = marksOf(scope.target);
  for (const id of scope.ids) here.delete(id);
}

/** Only while the person is not here. */
export function contact(eventId: string, scope: Scope, participantId: string, actorId: string | null) {
  if (!scope.ids.includes(participantId) || marksOf(scope.target).has(participantId)) return NOT_FOUND;
  if (actorId !== null) return readContact(eventId, actorId, participantId);
  const leader = roomBoardPeople(eventId)
    .map((person) => readGroupMember(eventId, person.participantId, participantId))
    .find((member) => member !== null);
  return { phone: leader?.phone ?? null };
}
