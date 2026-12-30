import { apiRequest } from "./client";
import { ApiError, isApiError } from "./errors";
import type { LifecycleStatus } from "./events";

/**
 * Operator ride board (DEC-118, backend/docs/api.md "차량"). Same shape as the room board: a working copy (vehicles +
 * one vehicle per person on the way there) and a publication participants see. The board is read with RIDE_WRITE or an
 * active space OWNER·ADMIN; every write needs RIDE_WRITE and a DRAFT or ACTIVE event. Capacity only warns; anyone
 * active can ride. `wantsRide` (단체 이동 차량, 카풀, or no 이동 수단 question) decides who counts as 미배정.
 *
 * Flights (DEC-134) are rides of kind FLIGHT. The board has lanes (갈 때·올 때 × 차량·항공편), one ride per person and lane:
 * the board read, assignments and order are of one lane; the publication covers all. Leaving the lane out is 갈 때 · 차량,
 * the only lane before.
 */
export type RideLeg = "OUTBOUND" | "RETURN";
export type RideKind = "VEHICLE" | "FLIGHT";
export type RideLane = { leg: RideLeg; kind: RideKind };
export const DEFAULT_LANE: RideLane = { leg: "OUTBOUND", kind: "VEHICLE" };
/** Trip order: bus to the airport, flight out, flight back, bus home. */
export const LANE_ORDER: RideLane[] = [
  DEFAULT_LANE,
  { leg: "OUTBOUND", kind: "FLIGHT" },
  { leg: "RETURN", kind: "FLIGHT" },
  { leg: "RETURN", kind: "VEHICLE" },
];
export const sameLane = (a: RideLane, b: RideLane) => a.leg === b.leg && a.kind === b.kind;

/** A lane in use with its own counts (a flight lane needs everyone active). */
export type BoardLane = RideLane & { rideCount: number; eligibleCount: number; assignedCount: number; unassignedCount: number };
export type RideWarning = { code: "OVER_CAPACITY"; count?: number; capacity?: number };

export type Ride = {
  rideId: string;
  leg: RideLeg;
  kind: RideKind;
  /** 편명 for a flight. */
  name: string;
  /** 출발 공항 for a flight. */
  meetingPoint: string | null;
  departureDay: number | null;
  /** `HH:mm`. */
  departureTime: string | null;
  /** Flights only: 도착 공항, its event day and local `HH:mm`. */
  arrivalPoint: string | null;
  arrivalDay: number | null;
  arrivalTime: string | null;
  capacity: number | null;
  /** Operators only. */
  driverNote: string | null;
  sortOrder: number;
  version: number;
  /** The car of a driving participant who offers seats (DEC-170): `rideId` is the driver's id; no edit, delete or order. */
  carpool: boolean;
  memberCount: number;
  warnings: RideWarning[];
  /** 담당 (DEC-176): who counts the people in it before it leaves; one of its riders or null. */
  leadParticipantId: string | null;
};

export type RideParticipant = {
  participantId: string;
  applicationId: string | null;
  name: string;
  cohort: string | null;
  /** The 이동 수단 answer while its option is shown. */
  transport: { optionId: string; label: string } | null;
  /** The 성별 answer while its option is shown (DEC-168). */
  gender: { optionId: string; label: string } | null;
  wantsRide: boolean;
  /** Chose 카풀 (DEC-170), and where they want to be picked up. */
  wantsCarpool: boolean;
  carpoolArea: string | null;
  group: { groupId: string; name: string } | null;
  draftGroupId: string | null;
  rideId: string | null;
  publishedRideId: string | null;
};

export type RidePublication = {
  lastPublishedAt: string | null;
  lastPublishedByDisplayName: string | null;
  activeCount: number;
  eligibleCount: number;
  assignedCount: number;
  unassignedCount: number;
  changedParticipantCount: number;
  rideChanges: number;
  hasUnpublishedChanges: boolean;
};

export type RideGroup = { groupId: string; name: string; sortOrder: number };

export type RideBoard = {
  eventStatus: LifecycleStatus;
  boardVersion: number;
  transportAsked: boolean;
  rides: Ride[];
  participants: RideParticipant[];
  withdrawn: { participantId: string; name: string; rideId: string | null }[];
  publication: RidePublication;
  groups: RideGroup[];
  /** The group working copy's groups; empty without `GROUP_WRITE` (DEC-168). */
  draftGroups: RideGroup[];
  days: { day: number; date: string }[];
  /** The lane read. */
  lane: RideLane;
  lanes: BoardLane[];
};

export type RideFields = {
  /** Create only; a ride cannot move to another lane. */
  leg?: RideLeg;
  kind?: RideKind;
  arrivalPoint?: string | null;
  arrivalDay?: number | null;
  arrivalTime?: string | null;
  name?: string;
  meetingPoint?: string | null;
  departureDay?: number | null;
  departureTime?: string | null;
  capacity?: number | null;
  driverNote?: string | null;
};

export type RideChange = { participantId: string; fromRideId: string | null; toRideId: string | null };
export type RideAssignResult = {
  changed: number;
  alreadyApplied: number;
  boardVersion: number;
  rides: { rideId: string; memberCount: number; warnings: RideWarning[] }[];
};

export type RidePublishResult = {
  result: "PUBLISHED" | "ALREADY_PUBLISHED";
  assignedCount: number;
  unassignedCount: number;
  changedParticipantCount: number;
  ridesWithWarnings: number;
  notifiedCount: number;
};

export const RIDE_NAME_MAX = 50;
export const RIDE_POINT_MAX = 100;
export const RIDE_NOTE_MAX = 200;
export const RIDE_CAPACITY_MAX = 100;
export const FLIGHT_CAPACITY_MAX = 500;
export const RIDE_CHANGES_MAX = 200;

const base = (eventId: string) => `/api/v1/operator/events/${eventId}`;

/** The default lane sends no query, as before DEC-134. */
export function getRideBoard(eventId: string, lane: RideLane = DEFAULT_LANE, signal?: AbortSignal): Promise<RideBoard> {
  const query = sameLane(lane, DEFAULT_LANE) ? undefined : { leg: lane.leg, kind: lane.kind };
  return apiRequest<unknown>(`${base(eventId)}/ride-board`, { signal, query }).then(parseRideBoard);
}

function laneBody(lane: RideLane): Partial<RideLane> {
  return sameLane(lane, DEFAULT_LANE) ? {} : { leg: lane.leg, kind: lane.kind };
}

export function createRide(eventId: string, fields: RideFields): Promise<{ ride: Ride; boardVersion: number }> {
  return apiRequest<unknown>(`${base(eventId)}/rides`, { method: "POST", body: fields }).then(parseWritten);
}

/** Only the keys given change; null clears (not `name`). */
export function updateRide(eventId: string, rideId: string, fields: RideFields, expectedVersion: number): Promise<{ ride: Ride; boardVersion: number }> {
  return apiRequest<unknown>(`${base(eventId)}/rides/${rideId}`, { method: "PATCH", body: { ...fields, expectedVersion } }).then(parseWritten);
}

export function deleteRide(eventId: string, rideId: string, expectedVersion: number): Promise<{ unassignedCount: number }> {
  return apiRequest<unknown>(`${base(eventId)}/rides/${rideId}`, { method: "DELETE", query: { expectedVersion } }).then((value) => {
    if (!isRecord(value) || !isCount(value.unassignedCount)) unexpected();
    return { unassignedCount: value.unassignedCount };
  });
}

export function reorderRides(eventId: string, rideIds: string[], lane: RideLane = DEFAULT_LANE): Promise<void> {
  return apiRequest<unknown>(`${base(eventId)}/rides/order`, { method: "PUT", body: { ...laneBody(lane), rideIds } }).then(() => undefined);
}

/** All or nothing, in one lane. Sending names, drag and drop and 조 단위 배정 all use this. */
export function assignRides(eventId: string, changes: RideChange[], lane: RideLane = DEFAULT_LANE): Promise<RideAssignResult> {
  return apiRequest<unknown>(`${base(eventId)}/ride-assignments`, { method: "POST", body: { ...laneBody(lane), changes } }).then((value) => {
    if (!isRecord(value) || !isCount(value.changed) || !isCount(value.alreadyApplied) || !isCount(value.boardVersion)) unexpected();
    const rides = Array.isArray(value.rides) ? value.rides : [];
    return {
      changed: value.changed,
      alreadyApplied: value.alreadyApplied,
      boardVersion: value.boardVersion,
      rides: rides.flatMap((ride) =>
        isRecord(ride) && typeof ride.rideId === "string" && isCount(ride.memberCount)
          ? [{ rideId: ride.rideId, memberCount: ride.memberCount, warnings: parseWarnings(ride.warnings) }]
          : [],
      ),
    };
  });
}

/** 409 CONCURRENT_MODIFICATION (+boardVersion) → 200 ALREADY_PUBLISHED → 409 CONFIRMATION_REQUIRED (+unassignedCount) → PUBLISHED. */
export function publishRides(
  eventId: string,
  body: { expectedBoardVersion: number; confirmUnassigned: boolean; notify: boolean },
): Promise<RidePublishResult> {
  return apiRequest<unknown>(`${base(eventId)}/rides/publish`, { method: "POST", body }).then((value) => {
    if (!isRecord(value) || (value.result !== "PUBLISHED" && value.result !== "ALREADY_PUBLISHED")) unexpected();
    const count = (key: string) => (isCount(value[key]) ? (value[key] as number) : 0);
    return {
      result: value.result,
      assignedCount: count("assignedCount"),
      unassignedCount: count("unassignedCount"),
      changedParticipantCount: count("changedParticipantCount"),
      ridesWithWarnings: count("ridesWithWarnings"),
      notifiedCount: count("notifiedCount"),
    };
  });
}

/** `conflicts[]` of 409 CONCURRENT_MODIFICATION from ride-assignments. */
export function rideConflicts(error: unknown): { participantId: string; currentRideId: string | null }[] {
  if (!isApiError(error, "CONCURRENT_MODIFICATION")) return [];
  const raw = error.extensions.conflicts;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) =>
    isRecord(item) && typeof item.participantId === "string"
      ? [{ participantId: item.participantId, currentRideId: typeof item.currentRideId === "string" ? item.currentRideId : null }]
      : [],
  );
}

export function parseRideBoard(value: unknown): RideBoard {
  if (!isRecord(value) || !isCount(value.boardVersion) || !Array.isArray(value.rides) || !Array.isArray(value.participants)) unexpected();
  const publication = isRecord(value.publication) ? value.publication : {};
  const count = (key: string) => (isCount(publication[key]) ? (publication[key] as number) : 0);
  return {
    eventStatus: (typeof value.eventStatus === "string" ? value.eventStatus : "ACTIVE") as LifecycleStatus,
    boardVersion: value.boardVersion,
    transportAsked: value.transportAsked === true,
    rides: value.rides.map(parseRide),
    participants: value.participants.flatMap((item) => {
      if (!isRecord(item) || typeof item.participantId !== "string" || typeof item.name !== "string") return [];
      const transport = isRecord(item.transport) && typeof item.transport.optionId === "string" ? item.transport : null;
      const gender = isRecord(item.gender) && typeof item.gender.optionId === "string" ? item.gender : null;
      const group = isRecord(item.group) && typeof item.group.groupId === "string" ? item.group : null;
      return [
        {
          participantId: item.participantId,
          applicationId: str(item.applicationId),
          name: item.name,
          cohort: str(item.cohort),
          transport: transport ? { optionId: transport.optionId as string, label: str(transport.label) ?? "" } : null,
          gender: gender ? { optionId: gender.optionId as string, label: str(gender.label) ?? "" } : null,
          wantsRide: item.wantsRide === true,
          wantsCarpool: item.wantsCarpool === true,
          carpoolArea: str(item.carpoolArea),
          group: group ? { groupId: group.groupId as string, name: str(group.name) ?? "" } : null,
          draftGroupId: str(item.draftGroupId),
          rideId: str(item.rideId),
          publishedRideId: str(item.publishedRideId),
        },
      ];
    }),
    withdrawn: (Array.isArray(value.withdrawn) ? value.withdrawn : []).flatMap((item) =>
      isRecord(item) && typeof item.participantId === "string" && typeof item.name === "string"
        ? [{ participantId: item.participantId, name: item.name, rideId: str(item.rideId) }]
        : [],
    ),
    publication: {
      lastPublishedAt: str(publication.lastPublishedAt),
      lastPublishedByDisplayName: str(publication.lastPublishedByDisplayName),
      activeCount: count("activeCount"),
      eligibleCount: count("eligibleCount"),
      assignedCount: count("assignedCount"),
      unassignedCount: count("unassignedCount"),
      changedParticipantCount: count("changedParticipantCount"),
      rideChanges: count("rideChanges"),
      hasUnpublishedChanges: publication.hasUnpublishedChanges === true,
    },
    groups: parseGroups(value.groups),
    draftGroups: parseGroups(value.draftGroups),
    days: (Array.isArray(value.days) ? value.days : []).flatMap((item) =>
      isRecord(item) && isCount(item.day) && typeof item.date === "string" ? [{ day: item.day, date: item.date }] : [],
    ),
    lane: laneOf(value),
    lanes: (Array.isArray(value.lanes) ? value.lanes : []).flatMap((item) =>
      isRecord(item)
        ? [
            {
              ...laneOf(item),
              rideCount: isCount(item.rideCount) ? item.rideCount : 0,
              eligibleCount: isCount(item.eligibleCount) ? item.eligibleCount : 0,
              assignedCount: isCount(item.assignedCount) ? item.assignedCount : 0,
              unassignedCount: isCount(item.unassignedCount) ? item.unassignedCount : 0,
            },
          ]
        : [],
    ),
  };
}

function parseGroups(value: unknown): RideGroup[] {
  return (Array.isArray(value) ? value : []).flatMap((item) =>
    isRecord(item) && typeof item.groupId === "string" && typeof item.name === "string"
      ? [{ groupId: item.groupId, name: item.name, sortOrder: isCount(item.sortOrder) ? item.sortOrder : 0 }]
      : [],
  );
}

/** A missing or unknown leg/kind reads as the default lane (a server from before DEC-134). */
function laneOf(value: Record<string, unknown>): RideLane {
  return { leg: value.leg === "RETURN" ? "RETURN" : "OUTBOUND", kind: value.kind === "FLIGHT" ? "FLIGHT" : "VEHICLE" };
}

function parseWritten(value: unknown): { ride: Ride; boardVersion: number } {
  if (!isRecord(value) || !isCount(value.boardVersion)) unexpected();
  return { ride: parseRide(value.ride), boardVersion: value.boardVersion };
}

function parseRide(value: unknown): Ride {
  if (!isRecord(value) || typeof value.rideId !== "string" || typeof value.name !== "string") unexpected();
  return {
    rideId: value.rideId,
    ...laneOf(value),
    name: value.name,
    meetingPoint: str(value.meetingPoint),
    departureDay: isCount(value.departureDay) ? value.departureDay : null,
    departureTime: str(value.departureTime),
    arrivalPoint: str(value.arrivalPoint),
    arrivalDay: isCount(value.arrivalDay) ? value.arrivalDay : null,
    arrivalTime: str(value.arrivalTime),
    capacity: isCount(value.capacity) ? value.capacity : null,
    driverNote: str(value.driverNote),
    sortOrder: isCount(value.sortOrder) ? value.sortOrder : 0,
    version: isCount(value.version) ? value.version : 0,
    carpool: value.carpool === true,
    memberCount: isCount(value.memberCount) ? value.memberCount : 0,
    warnings: parseWarnings(value.warnings),
    leadParticipantId: str(value.leadParticipantId),
  };
}

function parseWarnings(value: unknown): RideWarning[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) =>
    isRecord(item) && item.code === "OVER_CAPACITY"
      ? [{ code: "OVER_CAPACITY" as const, count: isCount(item.count) ? item.count : undefined, capacity: isCount(item.capacity) ? item.capacity : undefined }]
      : [],
  );
}

function unexpected(): never {
  throw new ApiError({ status: 200, code: "UNEXPECTED" });
}

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
