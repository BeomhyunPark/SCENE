import { memberQuery } from "./participant";
import { apiRequest } from "./client";
import { ApiError } from "./errors";
import { parseRideHeadcount, type RideHeadcount } from "./headcounts";

/**
 * The participant's vehicle from the latest ride publication (api.md "차량" `GET /participant/rides`, DEC-118 §8).
 * Shown before the arrival check-in (§9). The parser keeps only the keys listed here, so a rider list or a driver
 * note the server might add never reaches the screen.
 */
export type ParticipantRideStatus = "NOT_ELIGIBLE" | "NOT_PUBLISHED" | "UNASSIGNED" | "ASSIGNED";

export type MyRide = {
  leg: "OUTBOUND" | "RETURN";
  kind: "VEHICLE" | "FLIGHT";
  /** 편명 for a flight. */
  name: string;
  /** 출발 공항 for a flight. */
  meetingPoint: string | null;
  /** `YYYY-MM-DD`, or null when the vehicle or the event has no day. */
  departureDate: string | null;
  /** `HH:mm`, or null. */
  departureTime: string | null;
  /** Flights only (DEC-134): 도착 공항 and its local date and time, as on the ticket. */
  arrivalPoint: string | null;
  arrivalDate: string | null;
  arrivalTime: string | null;
  /** The numbers of the people this reader counts (DEC-176): the 담당 all of them, a 조장 their own 조; null for others. */
  headcount: RideHeadcount | null;
};

/**
 * `myRides` are the person's rides of every lane in trip order (DEC-134; bus to the airport, flight out, flight back);
 * `myRide` is the first. A server from before DEC-134 sends only `myRide`.
 */
export type ParticipantRides = { status: ParticipantRideStatus; publishedAt: string | null; myRide: MyRide | null; myRides: MyRide[] };

export function getParticipantRides(signal?: AbortSignal, memberId?: string | null): Promise<ParticipantRides> {
  return apiRequest<unknown>(`/api/v1/participant/rides${memberQuery(memberId)}`, { signal }).then(parseParticipantRides);
}

export function parseParticipantRides(value: unknown): ParticipantRides {
  if (!isRecord(value)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
  const status: ParticipantRideStatus =
    value.status === "NOT_ELIGIBLE" || value.status === "UNASSIGNED" || value.status === "ASSIGNED" ? value.status : "NOT_PUBLISHED";
  const listed = Array.isArray(value.myRides) ? value.myRides.flatMap((item) => (isRecord(item) && typeof item.name === "string" ? [parseRide(item)] : [])) : [];
  const single = isRecord(value.myRide) && typeof value.myRide.name === "string" ? parseRide(value.myRide) : null;
  const rides = status === "ASSIGNED" ? (listed.length > 0 ? listed : single ? [single] : []) : [];
  return {
    status: status === "ASSIGNED" && rides.length === 0 ? "UNASSIGNED" : status,
    publishedAt: text(value.publishedAt),
    myRide: rides[0] ?? null,
    myRides: rides,
  };
}

function parseRide(ride: Record<string, unknown>): MyRide {
  const flight = ride.kind === "FLIGHT";
  return {
    leg: ride.leg === "RETURN" ? "RETURN" : "OUTBOUND",
    kind: flight ? "FLIGHT" : "VEHICLE",
    name: ride.name as string,
    meetingPoint: text(ride.meetingPoint),
    departureDate: text(ride.departureDate),
    departureTime: text(ride.departureTime),
    arrivalPoint: flight ? text(ride.arrivalPoint) : null,
    arrivalDate: flight ? text(ride.arrivalDate) : null,
    arrivalTime: flight ? text(ride.arrivalTime) : null,
    headcount: parseRideHeadcount(ride.headcount),
  };
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "1월 22일 (금) 07:30", "1월 22일 (금)", "07:30" or null — the same words as the publish notification. */
export function departureText(ride: { departureDate: string | null; departureTime: string | null }): string | null {
  return dateTimeText(ride.departureDate, ride.departureTime);
}

/** The same words for any date and `HH:mm`. */
export function dateTimeText(date: string | null, time: string | null): string | null {
  const match = date ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  const day = match
    ? `${Number(match[2])}월 ${Number(match[3])}일 (${WEEKDAYS[new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay()]})`
    : null;
  const parts = [day, time].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" ") : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
