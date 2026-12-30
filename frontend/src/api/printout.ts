import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * GET …/printout (J11 #960, backend/docs/api.md "인쇄본"): the latest group, room and vehicle publications for paper.
 * Needs PARTICIPANT_READ; `phoneLast4` is null without PARTICIPANT_CONTACT_READ (`contactIncluded` false).
 */
export type PrintMember = {
  participantId: string;
  name: string;
  cohort: string | null;
  gender: string | null;
  room: string | null;
  phoneLast4: string | null;
  leader: boolean;
  deputy: boolean;
};
export type PrintGroup = { groupId: string; name: string; members: PrintMember[] };
export type PrintRoomMember = { participantId: string; name: string; group: string | null };
export type PrintRoom = { roomId: string; name: string; locationNote: string | null; members: PrintRoomMember[] };
/** 공개한 차량 (DEC-187). 항공편과 카풀은 없다. `departureDay`는 행사 며칠째인지, `departureTime`은 `HH:mm`. */
export type PrintRide = {
  rideId: string;
  leg: "OUTBOUND" | "RETURN";
  name: string;
  meetingPoint: string | null;
  departureDay: number | null;
  departureTime: string | null;
  members: PrintRoomMember[];
};
export type Printout = {
  groups: { publishedAt: string | null; contactIncluded: boolean; groups: PrintGroup[] };
  rooms: { publishedAt: string | null; rooms: PrintRoom[] };
  rides: { publishedAt: string | null; rides: PrintRide[] };
};

export function getPrintout(eventId: string, signal?: AbortSignal): Promise<Printout> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/printout`, { signal }).then(parse);
}

function parse(value: unknown): Printout {
  if (!isRecord(value) || !isRecord(value.groups) || !isRecord(value.rooms)) throw unexpected();
  const groups = value.groups;
  const rooms = value.rooms;
  // A server from before DEC-187 sends no rides.
  const rides = isRecord(value.rides) ? value.rides : { publishedAt: null, rides: [] };
  return {
    groups: {
      publishedAt: text(groups.publishedAt),
      contactIncluded: groups.contactIncluded === true,
      groups: list(groups.groups).map((group) => ({
        groupId: String(group.groupId),
        name: String(group.name),
        members: list(group.members).map((member) => ({
          participantId: String(member.participantId),
          name: String(member.name),
          cohort: text(member.cohort),
          gender: text(member.gender),
          room: text(member.room),
          phoneLast4: text(member.phoneLast4),
          leader: member.leader === true,
          deputy: member.deputy === true,
        })),
      })),
    },
    rooms: {
      publishedAt: text(rooms.publishedAt),
      rooms: list(rooms.rooms).map((room) => ({
        roomId: String(room.roomId),
        name: String(room.name),
        locationNote: text(room.locationNote),
        members: namesOf(room.members),
      })),
    },
    rides: {
      publishedAt: text(rides.publishedAt),
      rides: list(rides.rides).map((ride) => ({
        rideId: String(ride.rideId),
        leg: ride.leg === "RETURN" ? "RETURN" : "OUTBOUND",
        name: String(ride.name),
        meetingPoint: text(ride.meetingPoint),
        departureDay: typeof ride.departureDay === "number" ? ride.departureDay : null,
        departureTime: text(ride.departureTime),
        members: namesOf(ride.members),
      })),
    },
  };
}

function namesOf(value: unknown): PrintRoomMember[] {
  return list(value).map((member) => ({ participantId: String(member.participantId), name: String(member.name), group: text(member.group) }));
}

function list(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw unexpected();
  return value.map((item) => {
    if (!isRecord(item)) throw unexpected();
    return item;
  });
}

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unexpected(): ApiError {
  return new ApiError({ status: 200, code: "UNEXPECTED" });
}
