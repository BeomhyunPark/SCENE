import { memberQuery } from "./participant";
import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 인원 확인 (DEC-176, api.md "인원 확인"): who is here before a vehicle leaves or a group moves. The 담당 of a vehicle
 * counts everyone in it, a 조장·부조장 their own group, and operators every vehicle; all of them write the same marks.
 * It is not an arrival record. A phone comes one person at a time and each read is logged, so it is never cached.
 */
export type HeadcountMember = {
  participantId: string;
  name: string;
  cohort: string | null;
  present: boolean;
  /** Group count only: not checked in at the desk while others of the group are. */
  notArrived: boolean;
};
export type HeadcountSection = { name: string | null; members: HeadcountMember[] };
export type Headcount = { name: string; sections: HeadcountSection[] };
export type HeadcountNumbers = { present: number; total: number };
export type RideHeadcount = HeadcountNumbers & { rideId: string };

/** One list to count, for a participant or an operator. */
export type HeadcountSource = {
  read: (signal?: AbortSignal) => Promise<Headcount>;
  mark: (participantId: string, present: boolean) => Promise<unknown>;
  restart: () => Promise<Headcount>;
  /** Null when the person gave no phone. */
  phone: (participantId: string) => Promise<string | null>;
};

/** `rideId` null is the reader's own group. */
export function participantHeadcount(rideId: string | null, memberId: string | null): HeadcountSource {
  const target = rideId === null ? "group" : `rides/${encodeURIComponent(rideId)}`;
  return source(`/api/v1/participant/headcounts/${target}`, memberQuery(memberId));
}

export function operatorHeadcount(eventId: string, rideId: string): HeadcountSource {
  return source(`/api/v1/operator/events/${eventId}/headcounts/rides/${encodeURIComponent(rideId)}`, "");
}

function source(path: string, query: string): HeadcountSource {
  const member = (participantId: string) => `${path}/members/${encodeURIComponent(participantId)}`;
  return {
    read: (signal) => apiRequest<unknown>(`${path}${query}`, { signal }).then(parseHeadcount),
    mark: (participantId, present) => apiRequest<unknown>(`${member(participantId)}${query}`, { method: "PUT", body: { present } }),
    restart: () => apiRequest<unknown>(`${path}/members${query}`, { method: "DELETE" }).then(parseHeadcount),
    phone: (participantId) =>
      apiRequest<unknown>(`${member(participantId)}/contact${query}`).then((value) => {
        if (!isRecord(value)) throw unexpected();
        return text(value.phone);
      }),
  };
}

/** The numbers of every published vehicle, for the operator cards. */
export function getRideHeadcounts(eventId: string, signal?: AbortSignal): Promise<RideHeadcount[]> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/headcounts/rides`, { signal }).then((value) => {
    if (!Array.isArray(value)) throw unexpected();
    return value.flatMap((item) => parseRideHeadcount(item) ?? []);
  });
}

/** 담당 of a vehicle: one of the people in it, or null for nobody. Saved at once, without publishing. */
export function setRideLead(eventId: string, rideId: string, participantId: string | null): Promise<void> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/rides/${rideId}/lead`, { method: "PUT", body: { participantId } }).then(() => undefined);
}

export function parseHeadcountNumbers(value: unknown): HeadcountNumbers | null {
  return isRecord(value) && isCount(value.present) && isCount(value.total) ? { present: value.present, total: value.total } : null;
}

export function parseRideHeadcount(value: unknown): RideHeadcount | null {
  const numbers = parseHeadcountNumbers(value);
  return numbers && isRecord(value) && typeof value.rideId === "string" ? { rideId: value.rideId, ...numbers } : null;
}

function parseHeadcount(value: unknown): Headcount {
  if (!isRecord(value) || typeof value.name !== "string" || !Array.isArray(value.sections)) throw unexpected();
  return {
    name: value.name,
    sections: value.sections.flatMap((section) => {
      if (!isRecord(section) || !Array.isArray(section.members)) return [];
      const members = section.members.flatMap((member) =>
        isRecord(member) && typeof member.participantId === "string" && typeof member.name === "string"
          ? [
              {
                participantId: member.participantId,
                name: member.name,
                cohort: text(member.cohort),
                present: member.present === true,
                notArrived: member.notArrived === true,
              },
            ]
          : [],
      );
      return [{ name: text(section.name), members }];
    }),
  };
}

function unexpected(): ApiError {
  return new ApiError({ status: 200, code: "UNEXPECTED" });
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
