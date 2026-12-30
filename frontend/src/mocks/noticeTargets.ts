import { feePeople, feeSettingsOf } from "./feeStore";
import { publishedGroupMembers, readParticipantGroup } from "./groupStore";
import { featuresOf } from "./handlers/events";
import { checkInCandidates } from "./participantStore";
import { publishedRideList } from "./rideBoardStore";
import { roomPublications } from "./roomBoardStore";
import { permissionsFor } from "./taskStore";

/** Shaped like AudienceTargets (DEC-178): who a notice for some groups, rides, rooms or 회비 미납자 reaches. */
export type PickType = "GROUP" | "RIDE" | "ROOM" | "UNPAID";
export type PickRow = { type: PickType; ids: string[] };
type Option = { id: string; name: string; leg?: "OUTBOUND" | "RETURN"; memberIds: string[] };

const FEATURE = { GROUP: "groups", RIDE: "rides", ROOM: "rooms", UNPAID: "fees" } as const;

function activeIds(eventId: string): string[] {
  return checkInCandidates(eventId).map((person) => person.participantId);
}

/** The latest publication's targets of one kind; null while the feature is off. */
function targetsOf(eventId: string, type: PickType): Option[] | null {
  if (!featuresOf(eventId).includes(FEATURE[type])) return null;
  const active = activeIds(eventId);
  const keep = (ids: readonly string[]) => ids.filter((id) => active.includes(id));
  if (type === "GROUP") {
    return publishedGroupMembers(eventId).map((group) => ({ ...group, memberIds: keep(group.memberIds) }));
  }
  if (type === "RIDE") {
    return publishedRideList(eventId).map((ride) => ({ id: ride.rideId, name: ride.name, leg: ride.leg, memberIds: keep(ride.memberIds) }));
  }
  if (type === "ROOM") {
    return (roomPublications(eventId).at(-1)?.rooms ?? []).map((room) => ({ id: room.roomId, name: room.name, memberIds: keep(room.memberIds) }));
  }
  return [];
}

function unpaidIds(eventId: string): string[] | null {
  if (!featuresOf(eventId).includes("fees") || feeSettingsOf(eventId).amount === null) return null;
  return feePeople(eventId)
    .filter((person) => !person.paid && (person.amount ?? 0) > 0)
    .map((person) => person.participantId);
}

export function readsFinance(eventId: string, actorId: string): boolean {
  const perms = permissionsFor(eventId, actorId, actorId);
  return !("status" in perms) && perms.effective.includes("FINANCE_READ");
}

/** GET …/notices/audience-options. */
export function audienceOptions(eventId: string, actorId: string) {
  return {
    leaderIds: activeIds(eventId).filter((id) => readParticipantGroup(eventId, id).leader),
    groups: targetsOf(eventId, "GROUP"),
    rides: targetsOf(eventId, "RIDE"),
    rooms: targetsOf(eventId, "ROOM"),
    unpaidIds: readsFinance(eventId, actorId) ? unpaidIds(eventId) : null,
  };
}

/** The stored picks as the notice object shows them: targets by name, and UNPAID alone. */
export function pickEntries(eventId: string, picks: PickRow[]) {
  return picks.map((pick) => {
    if (pick.type === "UNPAID") return { type: pick.type };
    const targets = targetsOf(eventId, pick.type) ?? [];
    return {
      type: pick.type,
      targets: pick.ids.map((id) => {
        const target = targets.find((one) => one.id === id);
        return { id, name: target?.name ?? null, ...(target?.leg ? { leg: target.leg } : {}) };
      }),
    };
  });
}

export function knownPicks(eventId: string, picks: PickRow[]): boolean {
  return picks.every((pick) => {
    const ids = (targetsOf(eventId, pick.type) ?? []).map((one) => one.id);
    return pick.ids.every((id) => ids.includes(id));
  });
}

export function pickedBy(eventId: string, picks: PickRow[], participantId: string): boolean {
  return picks.some((pick) =>
    pick.type === "UNPAID"
      ? (unpaidIds(eventId) ?? []).includes(participantId)
      : (targetsOf(eventId, pick.type) ?? []).some((one) => pick.ids.includes(one.id) && one.memberIds.includes(participantId)),
  );
}
