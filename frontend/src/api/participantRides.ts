import { memberQuery } from "./participant";
import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * The participant's vehicle from the latest ride publication (api.md "차량" `GET /participant/rides`, DEC-118 §8).
 * Shown before the arrival check-in (§9). The parser keeps only the keys listed here, so a rider list or a driver
 * note the server might add never reaches the screen.
 */
export type ParticipantRideStatus = "NOT_ELIGIBLE" | "NOT_PUBLISHED" | "UNASSIGNED" | "ASSIGNED";

export type MyRide = {
  name: string;
  meetingPoint: string | null;
  /** `YYYY-MM-DD`, or null when the vehicle or the event has no day. */
  departureDate: string | null;
  /** `HH:mm`, or null. */
  departureTime: string | null;
};

export type ParticipantRides = { status: ParticipantRideStatus; publishedAt: string | null; myRide: MyRide | null };

export function getParticipantRides(signal?: AbortSignal, memberId?: string | null): Promise<ParticipantRides> {
  return apiRequest<unknown>(`/api/v1/participant/rides${memberQuery(memberId)}`, { signal }).then(parseParticipantRides);
}

export function parseParticipantRides(value: unknown): ParticipantRides {
  if (!isRecord(value)) throw new ApiError({ status: 200, code: "UNEXPECTED" });
  const status: ParticipantRideStatus =
    value.status === "NOT_ELIGIBLE" || value.status === "UNASSIGNED" || value.status === "ASSIGNED" ? value.status : "NOT_PUBLISHED";
  const ride = isRecord(value.myRide) && typeof value.myRide.name === "string" ? value.myRide : null;
  return {
    status: status === "ASSIGNED" && !ride ? "UNASSIGNED" : status,
    publishedAt: text(value.publishedAt),
    myRide:
      status === "ASSIGNED" && ride
        ? {
            name: ride.name as string,
            meetingPoint: text(ride.meetingPoint),
            departureDate: text(ride.departureDate),
            departureTime: text(ride.departureTime),
          }
        : null,
  };
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "1월 22일 (금) 07:30", "1월 22일 (금)", "07:30" or null — the same words as the publish notification. */
export function departureText(ride: { departureDate: string | null; departureTime: string | null }): string | null {
  const match = ride.departureDate ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(ride.departureDate) : null;
  const day = match
    ? `${Number(match[2])}월 ${Number(match[3])}일 (${WEEKDAYS[new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay()]})`
    : null;
  const parts = [day, ride.departureTime].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" ") : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
