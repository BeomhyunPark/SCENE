import { localUsers } from "./fixtures/seed";
import { draftGroupList, publishedGroupList, roomBoardPeople } from "./groupStore";
import { eventById, spacesFor } from "./operatorStore";
import { bumpFeed } from "./participantFeedStore";
import { submittedApplicationIdOf } from "./participantStore";
import { permissionsFor } from "./taskStore";

/**
 * Shaped like RideController (DEC-118, DEC-134, api.md "차량") for the operator 차량 screen and the participant 내 차량
 * card in VITE_API_MOCK=1. Same order as the server: 404·403 → 400 body → 409 event state → 404 target → 409 version or
 * conflict → 200. The board is read and written one lane (leg × kind) at a time; the publication covers every lane.
 * People come from the group board mock (`roomBoardPeople`). The mock has no 이동 수단 question, so everyone needs a
 * ride (`wantsRide`), as on a server whose form does not ask.
 */
type Leg = "OUTBOUND" | "RETURN";
type Kind = "VEHICLE" | "FLIGHT";
type Lane = { leg: Leg; kind: Kind };

type RideRow = {
  rideId: string;
  leg: Leg;
  kind: Kind;
  name: string;
  meetingPoint: string | null;
  departureDay: number | null;
  departureTime: string | null;
  arrivalPoint: string | null;
  arrivalDay: number | null;
  arrivalTime: string | null;
  capacity: number | null;
  driverNote: string | null;
  sortOrder: number;
  version: number;
  /** A driving participant's car (DEC-170): `rideId` is the driver's id. */
  carpool: boolean;
};

type Publication = {
  publishedAt: string;
  publishedBy: string;
  boardVersion: number;
  rides: (Omit<RideRow, "version" | "driverNote"> & { memberIds: string[] })[];
};

type Board = {
  version: number;
  rides: RideRow[];
  assignments: Map<string, string>;
  /** 카풀 riders and their 동네, from `seedCarpool`; empty means the form does not ask how people come. */
  carpoolers: Map<string, string | null>;
  publications: Publication[];
};

export type RideFailure = {
  status: number;
  code: string;
  errors?: { field: string }[];
  version?: number;
  boardVersion?: number;
  reason?: string;
  unassignedCount?: number;
  conflicts?: { participantId: string; currentRideId: string | null }[];
};

const ORDER: Lane[] = [
  { leg: "OUTBOUND", kind: "VEHICLE" },
  { leg: "OUTBOUND", kind: "FLIGHT" },
  { leg: "RETURN", kind: "FLIGHT" },
  { leg: "RETURN", kind: "VEHICLE" },
];
const DEFAULT = ORDER[0];
const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

let boards = new Map<string, Board>();
/** 담당 by ride (DEC-176): `ride_leads`, outside the board version. */
const leads = new Map<string, string>();

export function resetRideBoardStore(): void {
  boards = new Map();
  leads.clear();
}

const laneKey = (lane: Lane) => `${lane.leg}:${lane.kind}`;
const same = (a: Lane, b: Lane) => a.leg === b.leg && a.kind === b.kind;
const rank = (lane: Lane) => ORDER.findIndex((item) => same(item, lane));
const slot = (participantId: string, lane: Lane) =>
  `${participantId}|${laneKey(lane)}`;

function boardOf(eventId: string): Board {
  let board = boards.get(eventId);
  if (!board)
    boards.set(
      eventId,
      (board = {
        version: 0,
        rides: [],
        assignments: new Map(),
        carpoolers: new Map(),
        publications: [],
      }),
    );
  return board;
}

function people(eventId: string) {
  return roomBoardPeople(eventId);
}

function active(eventId: string) {
  return people(eventId).filter((person) => person.submitted);
}

function days(eventId: string): { day: number; date: string }[] {
  const event = eventById(eventId);
  if (!event?.startDate || !event.endDate) return [];
  const out: { day: number; date: string }[] = [];
  const start = Date.parse(`${event.startDate}T00:00:00Z`);
  const end = Date.parse(`${event.endDate}T00:00:00Z`);
  for (let at = start, day = 1; at <= end; at += 86_400_000, day += 1)
    out.push({ day, date: new Date(at).toISOString().slice(0, 10) });
  return out;
}

function hasPermission(eventId: string, actorId: string, key: string): boolean {
  const perms = permissionsFor(eventId, actorId, actorId);
  return !("status" in perms) && perms.effective.includes(key);
}

function readGate(eventId: string, actorId: string): RideFailure | null {
  const event = eventById(eventId);
  if (!event) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const role = spacesFor(actorId).find(
    (space) => space.spaceId === event.spaceId,
  )?.role;
  if (
    hasPermission(eventId, actorId, "RIDE_WRITE") ||
    role === "OWNER" ||
    role === "ADMIN"
  )
    return null;
  const perms = permissionsFor(eventId, actorId, actorId);
  return "status" in perms ? perms : { status: 403, code: "FORBIDDEN" };
}

function writeGate(eventId: string, actorId: string): RideFailure | null {
  if (!eventById(eventId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) return perms;
  return perms.effective.includes("RIDE_WRITE")
    ? null
    : { status: 403, code: "FORBIDDEN" };
}

function stateGate(eventId: string): RideFailure | null {
  const status = eventById(eventId)!.lifecycleStatus;
  if (status === "ENDED") return { status: 409, code: "EVENT_ENDED" };
  if (status === "ARCHIVED") return { status: 409, code: "EVENT_ARCHIVED" };
  return null;
}

const invalid = (field: string): RideFailure => ({
  status: 400,
  code: "VALIDATION_FAILED",
  errors: [{ field }],
});

function laneOf(leg: unknown, kind: unknown): Lane | RideFailure {
  if (leg != null && leg !== "OUTBOUND" && leg !== "RETURN")
    return invalid("leg");
  if (kind != null && kind !== "VEHICLE" && kind !== "FLIGHT")
    return invalid("kind");
  return {
    leg: (leg as Leg | null) ?? "OUTBOUND",
    kind: (kind as Kind | null) ?? "VEHICLE",
  };
}

function isFailure(value: object): value is RideFailure {
  return "status" in value && "code" in value;
}

function lanesInUse(board: Board): Lane[] {
  const used = ORDER.filter((lane) =>
    board.rides.some((ride) => same(ride, lane)),
  );
  return used.length > 0 ? used : [DEFAULT];
}

/** Whose own car is on the board (DEC-170): they need no ride. */
function drives(eventId: string, participantId: string): boolean {
  return boardOf(eventId).rides.some((ride) => ride.rideId === participantId);
}

function placed(
  eventId: string,
  lane: Lane,
  participantId: string,
): string | null {
  return boardOf(eventId).assignments.get(slot(participantId, lane)) ?? null;
}

function counts(eventId: string, lane: Lane) {
  const people = active(eventId);
  const has = (person: { participantId: string }) =>
    placed(eventId, lane, person.participantId) !== null;
  const needs = people.filter(
    (person) => lane.kind === "FLIGHT" || !drives(eventId, person.participantId),
  );
  return {
    eligibleCount: needs.length,
    assignedCount: people.filter(has).length,
    unassignedCount: needs.filter((person) => !has(person)).length,
  };
}

function boardRide(eventId: string, ride: RideRow) {
  const memberCount = active(eventId).filter(
    (person) => placed(eventId, ride, person.participantId) === ride.rideId,
  ).length;
  const lead = leads.get(ride.rideId) ?? null;
  return {
    ...ride,
    memberCount,
    leadParticipantId:
      lead !== null && placed(eventId, ride, lead) === ride.rideId ? lead : null,
    warnings:
      ride.capacity !== null && memberCount > ride.capacity
        ? [
            {
              code: "OVER_CAPACITY",
              count: memberCount,
              capacity: ride.capacity,
            },
          ]
        : [],
  };
}

function sorted(board: Board, lane?: Lane): RideRow[] {
  return board.rides
    .filter((ride) => !lane || same(ride, lane))
    .sort((a, b) => rank(a) - rank(b) ||
        Number(a.carpool) - Number(b.carpool) ||
        a.sortOrder - b.sortOrder);
}

function snapshot(eventId: string): Publication["rides"] {
  const board = boardOf(eventId);
  const people = active(eventId);
  const ridden = new Set(board.assignments.values());
  const shown = sorted(board).filter(
    (ride) => !ride.carpool || ridden.has(ride.rideId),
  );
  return shown.map((row) => {
    const ride: Omit<RideRow, "version" | "driverNote"> & {
      version?: number;
      driverNote?: string | null;
    } = { ...row };
    delete ride.version;
    delete ride.driverNote;
    return {
      ...ride,
      memberIds: people
        .filter(
          (person) =>
            placed(eventId, ride, person.participantId) === ride.rideId,
        )
        .map((person) => person.participantId),
    };
  });
}

function differences(eventId: string): { people: number; rides: number } {
  const board = boardOf(eventId);
  const latest = board.publications.at(-1);
  const now = snapshot(eventId);
  const before = latest?.rides ?? [];
  const placementsOf = (rides: Publication["rides"]) => {
    const out = new Map<string, string>();
    for (const ride of rides)
      for (const id of ride.memberIds) out.set(slot(id, ride), ride.rideId);
    return out;
  };
  const was = placementsOf(before);
  const is = placementsOf(now);
  const changedPeople = active(eventId).filter((person) =>
    ORDER.some(
      (lane) =>
        was.get(slot(person.participantId, lane)) !==
        is.get(slot(person.participantId, lane)),
    ),
  ).length;
  const shown = (ride: Publication["rides"][number]) =>
    JSON.stringify({ ...ride, memberIds: undefined });
  const beforeById = new Map(before.map((ride) => [ride.rideId, ride]));
  let rides = now.filter(
    (ride) =>
      !beforeById.has(ride.rideId) ||
      shown(beforeById.get(ride.rideId)!) !== shown(ride),
  ).length;
  rides += before.filter(
    (ride) => !now.some((item) => item.rideId === ride.rideId),
  ).length;
  return { people: changedPeople, rides };
}

function transportOf(eventId: string, participantId: string) {
  const { carpoolers } = boardOf(eventId);
  if (carpoolers.size === 0) return null;
  if (drives(eventId, participantId))
    return { optionId: "opt_car", label: "자차 (직접 운전)" };
  return carpoolers.has(participantId)
    ? { optionId: "opt_ride", label: "카풀 (다른 사람 차를 타요)" }
    : { optionId: "opt_group", label: "단체 이동 차량" };
}

export function readRideBoard(eventId: string, actorId: string, url: URL) {
  const gate = readGate(eventId, actorId);
  if (gate) return gate;
  const lane = laneOf(
    url.searchParams.get("leg"),
    url.searchParams.get("kind"),
  );
  if (isFailure(lane)) return lane;
  const board = boardOf(eventId);
  const latest = board.publications.at(-1) ?? null;
  const published = new Map<string, string>();
  for (const ride of latest?.rides ?? [])
    if (same(ride, lane))
      for (const id of ride.memberIds) published.set(id, ride.rideId);
  const total = lanesInUse(board).map((item) => counts(eventId, item));
  const sum = (key: "eligibleCount" | "assignedCount" | "unassignedCount") =>
    total.reduce((acc, item) => acc + item[key], 0);
  const diff = differences(eventId);
  const drafts = hasPermission(eventId, actorId, "GROUP_WRITE");
  return {
    eventStatus: eventById(eventId)!.lifecycleStatus,
    boardVersion: board.version,
    transportAsked: board.carpoolers.size > 0,
    rides: sorted(board, lane).map((ride) => boardRide(eventId, ride)),
    participants: active(eventId).map((person) => ({
      participantId: person.participantId,
      applicationId:
        person.applicationId ??
        submittedApplicationIdOf(eventId, person.participantId),
      name: person.name,
      cohort: person.cohort,
      transport: transportOf(eventId, person.participantId),
      gender: person.gender,
      wantsRide: !drives(eventId, person.participantId),
      wantsCarpool: board.carpoolers.has(person.participantId),
      carpoolArea: board.carpoolers.get(person.participantId) ?? null,
      group: person.group,
      draftGroupId: drafts ? person.draftGroupId : null,
      rideId: placed(eventId, lane, person.participantId),
      publishedRideId: published.get(person.participantId) ?? null,
    })),
    withdrawn: [],
    publication: {
      lastPublishedAt: latest?.publishedAt ?? null,
      lastPublishedByDisplayName: latest
        ? (localUsers.find((user) => user.userId === latest.publishedBy)
            ?.displayName ?? "운영자")
        : null,
      lastPublishedBoardVersion: latest?.boardVersion ?? null,
      activeCount: active(eventId).length,
      eligibleCount: sum("eligibleCount"),
      assignedCount: sum("assignedCount"),
      unassignedCount: sum("unassignedCount"),
      changedParticipantCount: diff.people,
      rideChanges: diff.rides,
      hasUnpublishedChanges: diff.people > 0 || diff.rides > 0,
    },
    groups: publishedGroupList(eventId),
    draftGroups: drafts ? draftGroupList(eventId) : [],
    days: days(eventId),
    leg: lane.leg,
    kind: lane.kind,
    lanes: lanesInUse(board).map((item) => ({
      ...item,
      rideCount: sorted(board, item).length,
      ...counts(eventId, item),
    })),
  };
}

function text(
  value: unknown,
  max: number,
  field: string,
): string | null | RideFailure {
  if (value == null) return null;
  if (typeof value !== "string" || [...value.trim()].length > max)
    return invalid(field);
  return value.trim() || null;
}

function values(
  eventId: string,
  body: Record<string, unknown>,
  kind: Kind,
  base: RideRow | null,
):
  | Omit<
      RideRow,
      "rideId" | "leg" | "kind" | "sortOrder" | "version" | "carpool"
    >
  | RideFailure {
  const has = (key: string) => key in body;
  const pick = <T>(
    key: string,
    read: () => T | RideFailure,
    fallback: T,
  ): T | RideFailure => (has(key) ? read() : fallback);
  const name = pick(
    "name",
    () =>
      typeof body.name === "string" &&
      body.name.trim() &&
      [...body.name.trim()].length <= 50
        ? body.name.trim()
        : invalid("name"),
    base?.name ?? "",
  );
  if (typeof name !== "string" || !name)
    return isFailure(name as object) ? (name as RideFailure) : invalid("name");
  const period = days(eventId).length || 31;
  const day = (key: string) => () =>
    body[key] == null
      ? null
      : Number.isInteger(body[key]) &&
          (body[key] as number) >= 1 &&
          (body[key] as number) <= period
        ? (body[key] as number)
        : invalid(key);
  const time = (key: string) => () =>
    body[key] == null
      ? null
      : typeof body[key] === "string" && TIME.test(body[key] as string)
        ? (body[key] as string)
        : invalid(key);
  if (
    kind === "VEHICLE" &&
    ["arrivalPoint", "arrivalDay", "arrivalTime"].some(
      (key) => body[key] != null,
    )
  )
    return invalid(
      ["arrivalPoint", "arrivalDay", "arrivalTime"].find(
        (key) => body[key] != null,
      )!,
    );
  const max = kind === "FLIGHT" ? 500 : 100;
  const out = {
    name,
    meetingPoint: pick(
      "meetingPoint",
      () => text(body.meetingPoint, 100, "meetingPoint"),
      base?.meetingPoint ?? null,
    ),
    departureDay: pick(
      "departureDay",
      day("departureDay"),
      base?.departureDay ?? null,
    ),
    departureTime: pick(
      "departureTime",
      time("departureTime"),
      base?.departureTime ?? null,
    ),
    arrivalPoint: pick(
      "arrivalPoint",
      () => text(body.arrivalPoint, 100, "arrivalPoint"),
      base?.arrivalPoint ?? null,
    ),
    arrivalDay: pick("arrivalDay", day("arrivalDay"), base?.arrivalDay ?? null),
    arrivalTime: pick(
      "arrivalTime",
      time("arrivalTime"),
      base?.arrivalTime ?? null,
    ),
    capacity: pick(
      "capacity",
      () =>
        body.capacity == null
          ? null
          : Number.isInteger(body.capacity) &&
              (body.capacity as number) >= 1 &&
              (body.capacity as number) <= max
            ? (body.capacity as number)
            : invalid("capacity"),
      base?.capacity ?? null,
    ),
    driverNote: pick(
      "driverNote",
      () => text(body.driverNote, 200, "driverNote"),
      base?.driverNote ?? null,
    ),
  };
  for (const value of Object.values(out))
    if (value !== null && typeof value === "object")
      return value as RideFailure;
  return out as Omit<
    RideRow,
    "rideId" | "leg" | "kind" | "sortOrder" | "version" | "carpool"
  >;
}

export function createRide(eventId: string, actorId: string, body: unknown) {
  const gate = writeGate(eventId, actorId);
  if (gate) return gate;
  if (!isRecord(body)) return invalid("name");
  const lane = laneOf(body.leg, body.kind);
  if (isFailure(lane)) return lane;
  const read = values(eventId, body, lane.kind, null);
  if (isFailure(read)) return read;
  const state = stateGate(eventId);
  if (state) return state;
  const board = boardOf(eventId);
  if (board.rides.filter((ride) => !ride.carpool).length >= 100)
    return { status: 409, code: "CONFLICT", reason: "RIDE_LIMIT" };
  if (
    board.rides.some((ride) => ride.leg === lane.leg && ride.name === read.name)
  )
    return { status: 409, code: "CONFLICT" };
  const ride: RideRow = {
    rideId: crypto.randomUUID(),
    ...lane,
    ...read,
    sortOrder: sorted(board, lane).length,
    version: 0,
    carpool: false,
  };
  board.rides.push(ride);
  board.version += 1;
  return { ride: boardRide(eventId, ride), boardVersion: board.version };
}

export function updateRide(
  eventId: string,
  rideId: string,
  actorId: string,
  body: unknown,
) {
  const gate = writeGate(eventId, actorId);
  if (gate) return gate;
  if (!isRecord(body) || !Number.isInteger(body.expectedVersion))
    return invalid("expectedVersion");
  const state = stateGate(eventId);
  if (state) return state;
  const board = boardOf(eventId);
  const ride = board.rides.find(
    (item) => item.rideId === rideId && !item.carpool,
  );
  if (!ride) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  if (body.leg != null && body.leg !== ride.leg) return invalid("leg");
  if (body.kind != null && body.kind !== ride.kind) return invalid("kind");
  const read = values(eventId, body, ride.kind, ride);
  if (isFailure(read)) return read;
  if (ride.version !== body.expectedVersion)
    return {
      status: 409,
      code: "CONCURRENT_MODIFICATION",
      version: ride.version,
    };
  if (
    read.name !== ride.name &&
    board.rides.some(
      (item) =>
        item.rideId !== rideId &&
        item.leg === ride.leg &&
        item.name === read.name,
    )
  )
    return { status: 409, code: "CONFLICT" };
  Object.assign(ride, read, { version: ride.version + 1 });
  board.version += 1;
  return { ride: boardRide(eventId, ride), boardVersion: board.version };
}

export function deleteRide(
  eventId: string,
  rideId: string,
  actorId: string,
  url: URL,
) {
  const gate = writeGate(eventId, actorId);
  if (gate) return gate;
  const state = stateGate(eventId);
  if (state) return state;
  const board = boardOf(eventId);
  const ride = board.rides.find(
    (item) => item.rideId === rideId && !item.carpool,
  );
  if (!ride) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  if (String(ride.version) !== url.searchParams.get("expectedVersion"))
    return {
      status: 409,
      code: "CONCURRENT_MODIFICATION",
      version: ride.version,
    };
  let removed = 0;
  for (const [key, value] of [...board.assignments]) {
    if (value === rideId) {
      board.assignments.delete(key);
      removed += 1;
    }
  }
  board.rides = board.rides.filter((item) => item.rideId !== rideId);
  board.version += 1;
  return { unassignedCount: removed, boardVersion: board.version };
}

export function reorderRides(eventId: string, actorId: string, body: unknown) {
  const gate = writeGate(eventId, actorId);
  if (gate) return gate;
  if (!isRecord(body) || !Array.isArray(body.rideIds))
    return invalid("rideIds");
  const lane = laneOf(body.leg, body.kind);
  if (isFailure(lane)) return lane;
  const state = stateGate(eventId);
  if (state) return state;
  const board = boardOf(eventId);
  const here = sorted(board, lane).filter((ride) => !ride.carpool);
  const ids = body.rideIds as string[];
  if (
    ids.length !== here.length ||
    !here.every((ride) => ids.includes(ride.rideId))
  )
    return { status: 409, code: "CONFLICT" };
  ids.forEach((id, index) => {
    const ride = board.rides.find((item) => item.rideId === id)!;
    ride.sortOrder = index;
  });
  board.version += 1;
  return { boardVersion: board.version };
}

export function assignRides(eventId: string, actorId: string, body: unknown) {
  const gate = writeGate(eventId, actorId);
  if (gate) return gate;
  if (
    !isRecord(body) ||
    !Array.isArray(body.changes) ||
    body.changes.length === 0 ||
    body.changes.length > 200
  )
    return invalid("changes");
  const lane = laneOf(body.leg, body.kind);
  if (isFailure(lane)) return lane;
  const state = stateGate(eventId);
  if (state) return state;
  const board = boardOf(eventId);
  const known = new Set(sorted(board, lane).map((ride) => ride.rideId));
  const ids = new Set(people(eventId).map((person) => person.participantId));
  const changes = body.changes as {
    participantId: string;
    fromRideId: string | null;
    toRideId: string | null;
  }[];
  if (
    changes.some(
      (change) =>
        !ids.has(change.participantId) ||
        (change.toRideId !== null && !known.has(change.toRideId)),
    )
  )
    return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const conflicts = changes
    .filter((change) => {
      const current = placed(eventId, lane, change.participantId);
      return current !== change.toRideId && current !== change.fromRideId;
    })
    .map((change) => ({
      participantId: change.participantId,
      currentRideId: placed(eventId, lane, change.participantId),
    }));
  if (conflicts.length > 0)
    return {
      status: 409,
      code: "CONCURRENT_MODIFICATION",
      conflicts,
      boardVersion: board.version,
    };
  const moves = changes.filter(
    (change) => placed(eventId, lane, change.participantId) !== change.toRideId,
  );
  const over = sorted(board, lane).find((ride) => {
    if (ride.capacity === null) return false;
    const arriving = moves.filter(
      (change) => change.toRideId === ride.rideId,
    ).length;
    const leaving = moves.filter(
      (change) =>
        placed(eventId, lane, change.participantId) === ride.rideId,
    ).length;
    return (
      arriving > leaving &&
      boardRide(eventId, ride).memberCount + arriving - leaving > ride.capacity
    );
  });
  if (over) return { status: 409, code: "CONFLICT", reason: "OVER_CAPACITY" };
  const touched = new Set<string>();
  for (const change of moves) {
    const before = placed(eventId, lane, change.participantId);
    if (before) touched.add(before);
    if (change.toRideId) {
      touched.add(change.toRideId);
      board.assignments.set(slot(change.participantId, lane), change.toRideId);
    } else board.assignments.delete(slot(change.participantId, lane));
  }
  if (moves.length > 0) board.version += 1;
  return {
    changed: moves.length,
    alreadyApplied: changes.length - moves.length,
    boardVersion: board.version,
    rides: sorted(board, lane)
      .filter((ride) => touched.has(ride.rideId))
      .map((ride) => {
        const shown = boardRide(eventId, ride);
        return {
          rideId: ride.rideId,
          memberCount: shown.memberCount,
          warnings: shown.warnings,
        };
      }),
  };
}

export function publishRides(
  eventId: string,
  actorId: string,
  body: unknown,
  now = new Date(),
) {
  const gate = writeGate(eventId, actorId);
  if (gate) return gate;
  if (!isRecord(body) || !Number.isInteger(body.expectedBoardVersion))
    return invalid("expectedBoardVersion");
  const state = stateGate(eventId);
  if (state) return state;
  const board = boardOf(eventId);
  if (board.version !== body.expectedBoardVersion)
    return {
      status: 409,
      code: "CONCURRENT_MODIFICATION",
      boardVersion: board.version,
    };
  const diff = differences(eventId);
  const total = lanesInUse(board).map((lane) => counts(eventId, lane));
  const assigned = total.reduce((acc, item) => acc + item.assignedCount, 0);
  const unassigned = total.reduce((acc, item) => acc + item.unassignedCount, 0);
  const latest = board.publications.at(-1);
  if (latest && diff.people === 0 && diff.rides === 0) {
    return {
      result: "ALREADY_PUBLISHED",
      publishedAt: latest.publishedAt,
      boardVersion: board.version,
      assignedCount: assigned,
      unassignedCount: unassigned,
      changedParticipantCount: 0,
      ridesWithWarnings: 0,
      notifiedCount: 0,
    };
  }
  if (unassigned > 0 && body.confirmUnassigned !== true)
    return {
      status: 409,
      code: "CONFIRMATION_REQUIRED",
      unassignedCount: unassigned,
    };
  board.publications.push({
    publishedAt: now.toISOString(),
    publishedBy: actorId,
    boardVersion: board.version,
    rides: snapshot(eventId),
  });
  bumpFeed(eventId, "rides");
  return {
    result: "PUBLISHED",
    publicationId: crypto.randomUUID(),
    publishedAt: now.toISOString(),
    boardVersion: board.version,
    assignedCount: assigned,
    unassignedCount: unassigned,
    changedParticipantCount: diff.people,
    ridesWithWarnings: sorted(board).filter(
      (ride) => boardRide(eventId, ride).warnings.length > 0,
    ).length,
    notifiedCount: body.notify === false ? 0 : diff.people,
  };
}

/** PUT /rides/{rideId}/lead (DEC-176): one of the people in the vehicle now, or null. */
export function setRideLead(
  eventId: string,
  rideId: string,
  actorId: string,
  body: unknown,
) {
  const gate = writeGate(eventId, actorId);
  if (gate) return gate;
  if (!isRecord(body) || !("participantId" in body))
    return invalid("participantId");
  const state = stateGate(eventId);
  if (state) return state;
  const ride = boardOf(eventId).rides.find(
    (item) => item.rideId === rideId && !item.carpool,
  );
  if (!ride) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const id = body.participantId as string | null;
  if (id === null) leads.delete(rideId);
  else if (placed(eventId, ride, id) !== rideId)
    return { status: 409, code: "CONFLICT" };
  else leads.set(rideId, id);
  return { rideId, participantId: id };
}

/** The published vehicles without 카풀 cars and their 담당, for the 인원 확인 mock. */
export function countableRides(eventId: string) {
  const known = new Set(active(eventId).map((person) => person.participantId));
  return (boardOf(eventId).publications.at(-1)?.rides ?? [])
    .filter((ride) => !ride.carpool)
    .map((ride) => ({
      rideId: ride.rideId,
      name: ride.name,
      memberIds: ride.memberIds.filter((id) => known.has(id)),
      lead: leads.get(ride.rideId) ?? null,
    }));
}

/** Who may read, or with `writing` change, the vehicles: the 인원 확인 mock asks the same. */
export function rideGate(
  eventId: string,
  actorId: string,
  writing: boolean,
): RideFailure | null {
  return writing
    ? (writeGate(eventId, actorId) ?? stateGate(eventId))
    : readGate(eventId, actorId);
}

/** Whether a ride publication exists (`features.rides`, DEC-118 §15). */
export function ridesPublished(eventId: string): boolean {
  return boardOf(eventId).publications.length > 0;
}

/** 인쇄본의 차량 (DEC-187): the latest publication's vehicles, without flights and carpools. */
export function publishedVehiclesOf(eventId: string) {
  const latest = boardOf(eventId).publications.at(-1);
  const names = new Map(active(eventId).map((person) => [person.participantId, person]));
  return {
    publishedAt: latest?.publishedAt ?? null,
    rides: (latest?.rides ?? [])
      .filter((ride) => ride.kind === "VEHICLE" && !ride.carpool)
      .sort((a, b) => rank(a) - rank(b) || a.sortOrder - b.sortOrder)
      .map((ride) => ({
        rideId: ride.rideId,
        leg: ride.leg,
        name: ride.name,
        meetingPoint: ride.meetingPoint,
        departureDay: ride.departureDay,
        departureTime: ride.departureTime,
        members: ride.memberIds.flatMap((id) => {
          const person = names.get(id);
          return person ? [{ participantId: id, name: person.name, group: person.group?.name ?? null }] : [];
        }),
      })),
  };
}

/** The latest publication's rides, own cars left out (DEC-170), for the notice mock's targets. */
export function publishedRideList(eventId: string): { rideId: string; name: string; leg: Leg; memberIds: string[] }[] {
  return (boardOf(eventId).publications.at(-1)?.rides ?? []).filter((ride) => !ride.carpool);
}

/** GET /participant/rides: every lane's ride in trip order, `myRide` the first. */
export function readParticipantRides(eventId: string, participantId: string) {
  const person = people(eventId).find(
    (item) => item.participantId === participantId,
  );
  if (!person?.submitted)
    return {
      status: "NOT_ELIGIBLE",
      publishedAt: null,
      myRide: null,
      myRides: null,
    };
  const latest = boardOf(eventId).publications.at(-1);
  if (!latest)
    return {
      status: "NOT_PUBLISHED",
      publishedAt: null,
      myRide: null,
      myRides: null,
    };
  const start = eventById(eventId)?.startDate ?? null;
  const date = (day: number | null) =>
    start && day !== null
      ? new Date(Date.parse(`${start}T00:00:00Z`) + (day - 1) * 86_400_000)
          .toISOString()
          .slice(0, 10)
      : null;
  const mine = latest.rides
    .filter((ride) => ride.memberIds.includes(participantId))
    .sort((a, b) => rank(a) - rank(b))
    .map((ride) => ({
      rideId: ride.rideId,
      name: ride.name,
      meetingPoint: ride.meetingPoint,
      departureDay: ride.departureDay,
      departureDate: date(ride.departureDay),
      departureTime: ride.departureTime,
      leg: ride.leg,
      kind: ride.kind,
      arrivalPoint: ride.arrivalPoint,
      arrivalDay: ride.arrivalDay,
      arrivalDate: date(ride.arrivalDay),
      arrivalTime: ride.arrivalTime,
    }));
  if (mine.length === 0)
    return {
      status: "UNASSIGNED",
      publishedAt: latest.publishedAt,
      myRide: null,
      myRides: null,
    };
  return {
    status: "ASSIGNED",
    publishedAt: latest.publishedAt,
    myRide: mine[0],
    myRides: mine,
  };
}

/**
 * Mock-click seam (`window.sceneMock.rides.seedFlightTrip(eventId)`): a 비전트립 with the bus to the airport, the flight out
 * and the flight back, everyone on both flights and the first half on the bus. Not published.
 */
export function seedFlightTrip(eventId: string): void {
  const board = boardOf(eventId);
  const add = (lane: Lane, ride: Partial<RideRow> & { name: string }) => {
    const row: RideRow = {
      rideId: crypto.randomUUID(),
      ...lane,
      meetingPoint: null,
      departureDay: null,
      departureTime: null,
      arrivalPoint: null,
      arrivalDay: null,
      arrivalTime: null,
      capacity: null,
      driverNote: null,
      sortOrder: sorted(board, lane).length,
      version: 0,
      carpool: false,
      ...ride,
    };
    board.rides.push(row);
    return row.rideId;
  };
  const last = days(eventId).length || 1;
  const bus = add(DEFAULT, {
    name: "1호차",
    meetingPoint: "교회 앞 주차장",
    departureDay: 1,
    departureTime: "05:30",
    capacity: 45,
    driverNote: "기사 김○○",
  });
  const out = add(ORDER[1], {
    name: "KE689",
    meetingPoint: "ICN",
    departureDay: 1,
    departureTime: "10:30",
    arrivalPoint: "PNH",
    arrivalDay: 1,
    arrivalTime: "13:20",
    capacity: 30,
    driverNote: "단체 PNR ABC123",
  });
  const back = add(ORDER[2], {
    name: "KE690",
    meetingPoint: "PNH",
    departureDay: Math.max(1, last - 1),
    departureTime: "23:40",
    arrivalPoint: "ICN",
    arrivalDay: last,
    arrivalTime: "07:00",
    capacity: 30,
  });
  const everyone = active(eventId);
  everyone.forEach((person, index) => {
    board.assignments.set(slot(person.participantId, ORDER[1]), out);
    if (index < everyone.length - 1)
      board.assignments.set(slot(person.participantId, ORDER[2]), back);
    if (index < Math.ceil(everyone.length / 2))
      board.assignments.set(slot(person.participantId, DEFAULT), bus);
  });
  board.version += 1;
}

/**
 * Mock-click seam (`window.sceneMock.rides.seedCarpool(eventId, riders, drivers)`): the last people of the roster chose
 * 카풀 or drive and offer seats (DEC-170). A rider's 동네 may be null. Everyone else takes the bus.
 */
export function seedCarpool(
  eventId: string,
  riders: (string | null)[],
  drivers: { area: string; seats: number; note?: string }[],
): void {
  const board = boardOf(eventId);
  const last = active(eventId).slice(-(riders.length + drivers.length));
  riders.forEach((area, index) =>
    board.carpoolers.set(last[index].participantId, area),
  );
  drivers.forEach((driver, index) => {
    const person = last[riders.length + index];
    board.rides.push({
      rideId: person.participantId,
      ...DEFAULT,
      name: `${person.cohort ? `${person.cohort} ` : ""}${person.name} 차`,
      meetingPoint: driver.area,
      departureDay: null,
      departureTime: null,
      arrivalPoint: null,
      arrivalDay: null,
      arrivalTime: null,
      capacity: driver.seats,
      driverNote: driver.note ?? null,
      sortOrder: index,
      version: 0,
      carpool: true,
    });
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
