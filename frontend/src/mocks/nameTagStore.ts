import type { NameTags } from "../api/nameTags";
import { checkInCodeFor, checkInTargets } from "./checkInStore";
import { deskStay, roomPublishedAt } from "./deskRooms";
import { readPublishedGroups } from "./groupStore";
import { eventById, spacesFor } from "./operatorStore";
import { permissionsFor } from "./taskStore";

type Failure = { status: number; code: string };

/**
 * GET …/name-tags (#963, DEC-113), shaped like NameTagService: submitted people from the check-in roster, the latest
 * group and room publications, the participant's own QR value. Needs PARTICIPANT_READ, or an organization OWNER/ADMIN.
 */
export function readNameTags(eventId: string, actorId: string): NameTags | Failure {
  const event = eventById(eventId);
  if (!event) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) {
    const role = spacesFor(actorId).find((space) => space.spaceId === event.spaceId)?.role;
    if (role !== "OWNER" && role !== "ADMIN") return perms;
  } else if (!perms.effective.includes("PARTICIPANT_READ")) {
    return { status: 403, code: "FORBIDDEN" };
  }
  const published = readPublishedGroups(eventId, actorId);
  if ("status" in published) return published;
  const order = new Map(published.groups.map((group, index) => [group.groupId, index]));
  const placed = new Map(published.groups.flatMap((group) => group.members.map((member) => [member.participantId, group] as const)));
  const items = checkInTargets(eventId)
    .map((person) => {
      const group = placed.get(person.participantId);
      const stay = deskStay(eventId, person.participantId);
      return {
        participantId: person.participantId,
        name: person.name,
        cohort: person.cohort,
        group: group ? { groupId: group.groupId, name: group.name } : null,
        room: stay.room ? { name: stay.room.name } : null,
        code: checkInCodeFor(eventId, person.participantId),
      };
    })
    .sort(
      (a, b) =>
        (a.group ? order.get(a.group.groupId)! : Number.MAX_SAFE_INTEGER) -
          (b.group ? order.get(b.group.groupId)! : Number.MAX_SAFE_INTEGER) ||
        a.name.localeCompare(b.name, "ko") ||
        a.participantId.localeCompare(b.participantId),
    );
  const counts = new Map<string, number>();
  for (const item of items) if (item.group) counts.set(item.group.groupId, (counts.get(item.group.groupId) ?? 0) + 1);
  return {
    groupsPublishedAt: published.publishedAt,
    roomsPublishedAt: roomPublishedAt(eventId),
    groups: published.groups
      .filter((group) => (counts.get(group.groupId) ?? 0) > 0)
      .map((group) => ({ groupId: group.groupId, name: group.name, count: counts.get(group.groupId)! })),
    items,
  };
}
