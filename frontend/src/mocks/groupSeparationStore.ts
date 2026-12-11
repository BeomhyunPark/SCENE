import { boardView } from "./groupStore";
import { permissionsFor } from "./taskStore";

/**
 * 같은 조 피하기 (DEC-124), shaped like GroupSeparationService: GROUP_SEPARATION_MANAGE for every read and
 * write, no reason stored, one row per unordered pair. Pairs whose people are not on the board (withdrawn) are
 * left out of reads, like the server's SUBMITTED filter.
 */
type Row = { separationId: string; eventId: string; a: string; b: string };
type Failure = { status: number; code: string };

let rows: Row[] = [];
let next = 1;

export function resetSeparationStore(): void {
  rows = [];
  next = 1;
}

export function mayManageSeparations(eventId: string, actorId: string): boolean {
  const perms = permissionsFor(eventId, actorId, actorId);
  return !("status" in perms) && perms.effective.includes("GROUP_SEPARATION_MANAGE");
}

function gate(eventId: string, actorId: string): Failure | null {
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) return perms;
  return perms.effective.includes("GROUP_SEPARATION_MANAGE") ? null : { status: 403, code: "FORBIDDEN" };
}

type BoardPerson = { participantId: string; name: string; groupId: string | null };

/** Board people and group names, read as the event's own data whoever asks (the server joins the tables). */
function boardPeople(eventId: string): { people: Map<string, BoardPerson>; groupNames: Map<string, string> } {
  const board = boardView(eventId);
  return {
    people: new Map(board.participants.map((person) => [person.participantId, person])),
    groupNames: new Map(board.groups.map((group) => [group.groupId, group.name])),
  };
}

function view(row: Row, people: Map<string, BoardPerson>, groupNames: Map<string, string>) {
  const person = (id: string) => {
    const found = people.get(id)!;
    return { participantId: id, name: found.name, groupId: found.groupId, groupName: found.groupId ? groupNames.get(found.groupId) ?? null : null };
  };
  const first = person(row.a);
  const second = person(row.b);
  return { separationId: row.separationId, people: [first, second], together: first.groupId !== null && first.groupId === second.groupId };
}

export function listSeparations(eventId: string, actorId: string) {
  const failure = gate(eventId, actorId);
  if (failure) return failure;
  const { people, groupNames } = boardPeople(eventId);
  return {
    items: rows.filter((row) => row.eventId === eventId && people.has(row.a) && people.has(row.b)).map((row) => view(row, people, groupNames)),
  };
}

export function addSeparationRow(eventId: string, actorId: string, body: unknown) {
  const failure = gate(eventId, actorId);
  if (failure) return failure;
  const ids = (body as { participantIds?: unknown } | null)?.participantIds;
  if (!Array.isArray(ids) || ids.length !== 2 || ids.some((id) => typeof id !== "string") || ids[0] === ids[1]) {
    return { status: 400, code: "VALIDATION_FAILED" };
  }
  const { people, groupNames } = boardPeople(eventId);
  if (!people.has(ids[0]) || !people.has(ids[1])) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const [a, b] = [String(ids[0]), String(ids[1])].sort();
  if (rows.some((row) => row.eventId === eventId && row.a === a && row.b === b)) return { status: 409, code: "CONFLICT" };
  const row = { separationId: `00000000-0000-4000-9000-${String(next++).padStart(12, "0")}`, eventId, a: a!, b: b! };
  rows.push(row);
  return view(row, people, groupNames);
}

export function removeSeparationRow(eventId: string, actorId: string, separationId: string): Failure | null {
  const failure = gate(eventId, actorId);
  if (failure) return failure;
  const before = rows.length;
  rows = rows.filter((row) => !(row.eventId === eventId && row.separationId === separationId));
  return rows.length === before ? { status: 404, code: "RESOURCE_NOT_FOUND" } : null;
}

/** Every pair of the event, for the auto assignment mock whoever runs it. */
export function separationPairs(eventId: string): [string, string][] {
  return rows.filter((row) => row.eventId === eventId).map((row) => [row.a, row.b]);
}

/**
 * DEC-124 §2-1, like GroupService.leaders: the leader and deputy the request would leave on the group may not be
 * a stored pair. Without deputyIds the group's current deputy stays.
 */
export function leaderPairRefused(eventId: string, groupId: string, body: unknown): boolean {
  const input = body as { participantIds?: unknown; deputyIds?: unknown } | null;
  const leader = Array.isArray(input?.participantIds) ? input.participantIds[0] : undefined;
  if (typeof leader !== "string") return false;
  let deputy: unknown;
  if (Array.isArray(input?.deputyIds)) deputy = input.deputyIds[0];
  else deputy = boardView(eventId).participants.find((person) => person.groupId === groupId && person.deputy)?.participantId;
  if (typeof deputy !== "string" || deputy === leader) return false;
  const [a, b] = [leader, deputy].sort();
  return rows.some((row) => row.eventId === eventId && row.a === a && row.b === b);
}
