import { apiRequest } from "./client";
import type { EventWordKeys } from "./eventWords";
import type { ItemPage } from "./types";

export type LifecycleStatus = "DRAFT" | "ACTIVE" | "ENDED" | "ARCHIVED";

export type EventType =
  | "RETREAT"
  | "VISION_TRIP"
  | "OUTREACH"
  | "SHORT_TERM_MISSION"
  | "BIBLE_SCHOOL"
  | "CAMP"
  | "WORKSHOP"
  | "OTHER";

export type EventListItem = {
  eventId: string;
  name: string;
  lifecycleStatus: LifecycleStatus;
  startDate: string | null;
  endDate: string | null;
  place: string | null;
  eventType: EventType | null;
  /** 띄엄띄엄 날짜 (#1324): every event date when a day is left out between start and end; else null or absent. */
  dates?: string[] | null;
};

export type EventDetail = EventListItem & {
  lifecycleVersion: number;
  /** The organization that runs the event (#387). An event-only collaborator sees it too. */
  spaceId: string;
  spaceName: string;
  /**
   * Features turned on for this event (#1003). Absent until the server stores them: read it only
   * through `enabledFeatures()` in eventFeatures.ts, which treats absent as all on.
   */
  features?: string[];
  /** IANA zone the event's dates and times are in (DEC-131); read it through `eventTimeZone()`. */
  timeZone?: string;
  /** 또래·집회·조 words (#1302); read them through `eventWords()` in eventWords.ts. */
  words?: Partial<EventWordKeys>;
  /** 팀 (#1273): the reader's team; absent or null for the 준비팀. */
  myTeamId?: string | null;
  /** 미배정 (#1273): the reader is a STAFF the OWNER has not placed yet. */
  myUnassigned?: boolean;
  /** 날마다 도착·귀가 (#1305): one arrival and one 귀가 per person on each event day; absent is false. */
  checkInDaily?: boolean;
  /** 보관 기간 (#1395): participants are deleted this many months after the last day; absent is 12. */
  privacyRetentionMonths?: number;
};

export type OperatorEventRole = "OWNER" | "MANAGER" | "STAFF";

/**
 * One event I operate, in any organization (GET /api/v1/operator/events, #387). `spaceMember` is
 * false for an event-only collaborator (DEC-039, DEC-060), such as someone who left the organization.
 */
export type OperatedEventItem = EventListItem & {
  spaceId: string;
  spaceName: string;
  eventRole: OperatorEventRole;
  spaceMember: boolean;
};

export type CreateEventInput = {
  name: string;
  startDate?: string;
  endDate?: string;
  /** 띄엄띄엄 날짜 (#1324): every event date, sent only when a day is left out. */
  dates?: string[];
  place?: string;
  eventType?: EventType;
  /** 날마다 도착·귀가 (#1305); sent only when true. */
  checkInDaily?: boolean;
  /** The kind's first words (#1302); left out, the event reads 또래·집회·조. */
  words?: EventWordKeys;
  /** IANA zone (DEC-131), asked of a trip abroad (#1343); left out, Asia/Seoul. */
  timeZone?: string;
};

/** A picked column of the event list. Without one the server puts the nearest event first (#1534). */
export type EventSort = { id: "name" | "startDate" | "place" | "lifecycleStatus"; dir: "asc" | "desc" };

export function listEvents(
  spaceId: string,
  query: { page: number; size: number; sort?: EventSort | null },
  signal?: AbortSignal,
): Promise<ItemPage<EventListItem>> {
  return apiRequest<ItemPage<EventListItem>>(`/api/v1/operator/spaces/${spaceId}/events`, {
    query: { page: query.page, size: query.size, sort: sortParam(query.sort) },
    signal,
  });
}

/** One page size for every reader of {@link listOperatedEvents}: they share its cached first page. */
export const OPERATED_PAGE_SIZE = 100;

/** Events I operate, whether or not I am a member of their organization (#387). */
export function listOperatedEvents(
  query: { page: number; size: number; sort?: EventSort | null },
  signal?: AbortSignal,
): Promise<ItemPage<OperatedEventItem>> {
  return apiRequest<ItemPage<OperatedEventItem>>("/api/v1/operator/events", {
    query: { page: query.page, size: query.size, sort: sortParam(query.sort) },
    signal,
  });
}

function sortParam(sort?: EventSort | null): string | undefined {
  return sort ? `${sort.id},${sort.dir}` : undefined;
}

export function createEvent(spaceId: string, input: CreateEventInput): Promise<EventDetail> {
  const body: Record<string, string | boolean | string[] | EventWordKeys> = { name: input.name };
  if (input.startDate) body.startDate = input.startDate;
  if (input.endDate) body.endDate = input.endDate;
  if (input.dates && input.startDate && input.endDate) body.dates = input.dates;
  if (input.place) body.place = input.place;
  if (input.eventType) body.eventType = input.eventType;
  if (input.checkInDaily) body.checkInDaily = true;
  if (input.words) body.words = input.words;
  if (input.timeZone) body.timeZone = input.timeZone;
  return apiRequest<EventDetail>(`/api/v1/operator/spaces/${spaceId}/events`, {
    method: "POST",
    body,
  });
}

/** What a copy takes along besides the form, the schedule working copy and the tasks (DEC-115). */
export type CopyEventInput = {
  name: string;
  startDate: string;
  endDate: string;
  /** 띄엄띄엄 날짜 (#1324), as on create. */
  dates?: string[];
  place?: string;
  eventType?: EventType;
  groups: boolean;
  rooms: boolean;
};

/**
 * POST /api/v1/operator/events/{sourceEventId}/copies (#965, DEC-115). A new DRAFT event in the
 * source's organization with the source's form, schedule working copy and tasks, and optionally its
 * group names and rooms. No participant, application or assignment crosses over.
 */
export function copyEvent(sourceEventId: string, input: CopyEventInput): Promise<EventDetail> {
  const body: Record<string, string | boolean | string[]> = {
    name: input.name,
    startDate: input.startDate,
    endDate: input.endDate,
    groups: input.groups,
    rooms: input.rooms,
  };
  if (input.dates) body.dates = input.dates;
  if (input.place) body.place = input.place;
  if (input.eventType) body.eventType = input.eventType;
  return apiRequest<EventDetail>(`/api/v1/operator/events/${sourceEventId}/copies`, {
    method: "POST",
    body,
  });
}

export function getEvent(eventId: string): Promise<EventDetail> {
  return apiRequest<EventDetail>(`/api/v1/operator/events/${eventId}`);
}

/** Keys to change; the others stay (DEC-092). The period goes as both dates together. */
export type UpdateEventInput = {
  name?: string;
  startDate?: string;
  endDate?: string;
  /** 띄엄띄엄 날짜 (#1324): with the period, every event date when a day is left out; left out, every day. */
  dates?: string[];
  place?: string | null;
  /** #1343: a kind picked by mistake; `409 FIELD_LOCKED` once an application is in. */
  eventType?: EventType;
  /** IANA zone (DEC-131). */
  timeZone?: string;
  /** 날마다 도착·귀가 (#1305). */
  checkInDaily?: boolean;
  /** #1302: the words to change; the 또래 word is `409 FIELD_LOCKED` once an application is in. */
  words?: Partial<EventWordKeys>;
  /** DEC-111 §7: an ACTIVE event's start moved past today cancels its check-ins; this confirms it. */
  confirmCheckInReset?: boolean;
};

/**
 * PATCH /api/v1/operator/events/{eventId} with EVENT_UPDATE. A period change on an event whose form
 * has an application is `409 EVENT_PERIOD_LOCKED`; otherwise the form setup follows on the server.
 */
export function updateEvent(eventId: string, input: UpdateEventInput): Promise<EventDetail> {
  return apiRequest<EventDetail>(`/api/v1/operator/events/${eventId}`, { method: "PATCH", body: input });
}

/**
 * POST /api/v1/operator/events/{eventId}/shift-dates (#916). Moves the whole period to a new start and
 * keeps its length, also after applications came in; the server moves the setup, the arrival and
 * departure answers, and tells participants. Current check-ins are cancelled with the move and need
 * `confirmCheckInReset`; without it the answer is `409 CONFIRMATION_REQUIRED` with `checkedInCount`.
 * `409 EVENT_PERIOD_LOCKED` carries `reason` (`NO_PERIOD`, `DAYS_CHANGED`).
 */
export function shiftEventDates(eventId: string, startDate: string, confirmCheckInReset: boolean): Promise<EventDetail> {
  return apiRequest<EventDetail>(`/api/v1/operator/events/${eventId}/shift-dates`, {
    method: "POST",
    body: { startDate, confirmCheckInReset },
  });
}

/** One line of the organization's event trash (#888). */
export type TrashedEvent = {
  eventId: string;
  name: string;
  deletedAt: string;
  /** When the server deletes it for good, 30 days after it was trashed. */
  purgeAt: string;
};

/** Organization OWNER or ADMIN only. An event not yet ended is `409 INVALID_STATE_TRANSITION`. */
export function trashEvent(eventId: string): Promise<void> {
  return apiRequest(`/api/v1/operator/events/${eventId}`, { method: "DELETE" });
}

export function restoreEvent(eventId: string): Promise<void> {
  return apiRequest(`/api/v1/operator/events/${eventId}/restore`, { method: "POST" });
}

export function listTrashedEvents(spaceId: string, signal?: AbortSignal): Promise<{ items: TrashedEvent[] }> {
  return apiRequest<{ items: TrashedEvent[] }>(`/api/v1/operator/spaces/${spaceId}/events/trash`, { signal });
}
