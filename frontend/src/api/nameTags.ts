import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 명찰 인쇄 (#963, DEC-113): what one printed name tag needs. Contract: backend/docs/api.md "명찰".
 * `items` come in print order (조 순서, 이름순, 조 없는 사람은 맨 뒤). `code` is the participant's own arrival QR value,
 * so it is only drawn on the print screen and never stored or logged. 404 means the server has no QR secret.
 */
export type NameTagGroup = { groupId: string; name: string };
export type NameTagGroupCount = NameTagGroup & { count: number };
export type NameTag = {
  participantId: string;
  name: string;
  cohort: string | null;
  group: NameTagGroup | null;
  room: { name: string } | null;
  code: string;
};
export type NameTags = {
  groupsPublishedAt: string | null;
  roomsPublishedAt: string | null;
  groups: NameTagGroupCount[];
  items: NameTag[];
};

export function getNameTags(eventId: string, signal?: AbortSignal): Promise<NameTags> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/name-tags`, { signal }).then(parseNameTags);
}

class Shape extends Error {}

function fail(): never {
  throw new Shape();
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : fail();
}

function str(value: unknown): string {
  return typeof value === "string" ? value : fail();
}

function nullableStr(value: unknown): string | null {
  return value === null || value === undefined ? null : str(value);
}

function list<T>(value: unknown, read: (item: unknown) => T): T[] {
  return Array.isArray(value) ? value.map(read) : fail();
}

function group(value: unknown): NameTagGroup {
  const v = record(value);
  return { groupId: str(v.groupId), name: str(v.name) };
}

export function parseNameTags(value: unknown): NameTags {
  try {
    const v = record(value);
    return {
      groupsPublishedAt: nullableStr(v.groupsPublishedAt),
      roomsPublishedAt: nullableStr(v.roomsPublishedAt),
      groups: list(v.groups, (raw) => {
        const g = record(raw);
        return { ...group(g), count: typeof g.count === "number" ? g.count : fail() };
      }),
      items: list(v.items, (raw) => {
        const i = record(raw);
        return {
          participantId: str(i.participantId),
          name: str(i.name),
          cohort: nullableStr(i.cohort),
          group: i.group === null || i.group === undefined ? null : group(i.group),
          room: i.room === null || i.room === undefined ? null : { name: str(record(i.room).name) },
          code: str(i.code),
        };
      }),
    };
  } catch (error) {
    if (error instanceof Shape) throw new ApiError({ status: 200, code: "UNEXPECTED" });
    throw error;
  }
}
