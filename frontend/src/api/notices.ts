import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * Notices (DEC-082, backend/docs/api.md "공지"). Titles and bodies may hold names and phone numbers,
 * so nothing here logs them.
 */
export type NoticeStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
/**
 * Who reads a notice: every mix of the groups `ALL` (참가자), `LEADERS` and `STAFF` the server keeps
 * (#1216, #1218). `EVERYONE` (전체) is `[ALL, STAFF]`, `LEADERS_STAFF` is `[LEADERS, STAFF]`; LEADERS
 * next to ALL is already inside it. `PICKED` holds none of them, only {@link NoticePicks} (DEC-178).
 */
export type NoticeAudienceType = "EVERYONE" | "ALL" | "LEADERS" | "STAFF" | "LEADERS_STAFF" | "PICKED";
export type NoticeGroup = "ALL" | "LEADERS" | "STAFF";

export function noticeGroups(audience: NoticeAudienceType): NoticeGroup[] {
  if (audience === "EVERYONE") return ["ALL", "STAFF"];
  if (audience === "LEADERS_STAFF") return ["LEADERS", "STAFF"];
  if (audience === "PICKED") return [];
  return [audience];
}

/** The audience for a set of groups, or `null` when none is chosen. */
export function audienceFromGroups(groups: NoticeGroup[]): NoticeAudienceType | null {
  const all = groups.includes("ALL");
  const leaders = groups.includes("LEADERS") && !all;
  const staff = groups.includes("STAFF");
  if (all) return staff ? "EVERYONE" : "ALL";
  if (leaders) return staff ? "LEADERS_STAFF" : "LEADERS";
  return staff ? "STAFF" : null;
}

/** 조·차량·방 of the latest publications, and 회비 미납자 (DEC-178). A notice reaches everyone in any of them. */
export type NoticePickKind = "GROUP" | "RIDE" | "ROOM";
export type NoticePick = { kind: NoticePickKind; id: string; name: string };
export type NoticePicks = { items: NoticePick[]; unpaid: boolean };
export const NO_PICKS: NoticePicks = { items: [], unpaid: false };

export function hasPicks(picks: NoticePicks): boolean {
  return picks.unpaid || picks.items.length > 0;
}

export type NoticeOption = { id: string; name: string; leg?: "OUTBOUND" | "RETURN"; memberIds: string[] };
/** A kind is null while its feature is off, and empty before its first publication. */
export type NoticeAudienceOptions = {
  leaderIds: string[];
  groups: NoticeOption[] | null;
  rides: NoticeOption[] | null;
  rooms: NoticeOption[] | null;
  /** null without 회비 or without FINANCE_READ. */
  unpaidIds: string[] | null;
};

export function getNoticeAudienceOptions(eventId: string, signal?: AbortSignal): Promise<NoticeAudienceOptions> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/notices/audience-options`, { signal }).then((value) => {
    if (!isRecord(value)) throw unexpected();
    return {
      leaderIds: strings(value.leaderIds),
      groups: optionsOf(value.groups),
      rides: optionsOf(value.rides),
      rooms: optionsOf(value.rooms),
      unpaidIds: Array.isArray(value.unpaidIds) ? strings(value.unpaidIds) : null,
    };
  });
}

/** "3호차", and "올 때 3호차" so both ways of a trip read apart. */
export function pickName(target: { name: string; leg?: unknown }): string {
  return target.leg === "RETURN" ? `올 때 ${target.name}` : target.name;
}

function optionsOf(value: unknown): NoticeOption[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((one) =>
    isRecord(one) && typeof one.id === "string" && typeof one.name === "string"
      ? [
          {
            id: one.id,
            name: one.name,
            ...(one.leg === "OUTBOUND" || one.leg === "RETURN" ? { leg: one.leg } : {}),
            memberIds: strings(one.memberIds),
          },
        ]
      : [],
  );
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : [];
}

/** Sends the notice's notification again to the participants who have not read it. */
export function remindNotice(eventId: string, noticeId: string): Promise<NoticeWriteResult> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/notices/${noticeId}/remind`, { method: "POST" }).then(parseWriteResult);
}

export const NOTICE_TITLE_MAX = 100;
export const NOTICE_BODY_MAX = 5_000;
/** Photos under one notice (DEC-185). */
export const NOTICE_PHOTOS_MAX = 5;
/** Published pinned notices per event (DEC-082 §8). */
export const NOTICE_PIN_LIMIT = 3;

export type OperatorNotice = {
  noticeId: string;
  title: string;
  body: string;
  important: boolean;
  pinned: boolean;
  audience: NoticeAudienceType;
  picks: NoticePicks;
  status: NoticeStatus;
  version: number;
  firstPublishedAt: string | null;
  publishedAt: string | null;
  editedAt: string | null;
  archivedAt: string | null;
  createdByDisplayName: string | null;
  updatedByDisplayName: string | null;
  updatedAt: string | null;
  /** D6 "읽음 M/N": only a published notice participants see; `null` otherwise. */
  reads: NoticeReads | null;
  /** 팀 (#1273): the teams that read it; empty for the 준비팀 alone, and always for a team reader. */
  teamIds: string[];
  /** 사진 (DEC-185), in the order they show. */
  photoIds: string[];
};

/** A photo in the editor: one the server already has (`photoId`), or a new JPEG as base64 without the `data:` prefix. */
export type NoticePhotoInput = { url: string; photoId?: string; data?: string };

export const noticePhotoUrl = (eventId: string, noticeId: string, photoId: string) =>
  `/api/v1/operator/events/${eventId}/notices/${noticeId}/photos/${photoId}`;
export const participantNoticePhotoUrl = (noticeId: string, photoId: string) =>
  `/api/v1/participant/notices/${noticeId}/photos/${photoId}`;

export type NoticeReads = { read: number; total: number };

export type OperatorNoticePage = { items: OperatorNotice[]; pinnedCount: number; nextBefore: string | null };

export type NoticeListQuery = {
  status?: NoticeStatus[];
  audience?: NoticeAudienceType[];
  before?: string;
  limit?: number;
};

export function listNotices(eventId: string, query: NoticeListQuery = {}, signal?: AbortSignal): Promise<OperatorNoticePage> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/notices`, {
    query: {
      status: query.status?.join(","),
      audience: query.audience?.join(","),
      before: query.before,
      limit: query.limit,
    },
    signal,
  }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.items) || typeof value.pinnedCount !== "number") throw unexpected();
    return {
      items: value.items.map(parseOperatorNotice),
      pinnedCount: value.pinnedCount,
      nextBefore: typeof value.nextBefore === "string" ? value.nextBefore : null,
    };
  });
}

export function getNotice(eventId: string, noticeId: string, signal?: AbortSignal): Promise<OperatorNotice> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/notices/${noticeId}`, { signal }).then(parseOperatorNotice);
}

export type NoticeInput = {
  title: string;
  body: string;
  important: boolean;
  pinned: boolean;
  audience: NoticeAudienceType;
  picks: NoticePicks;
  /** 팀 (#1273): the teams that read it. Left out, the server keeps what it has. */
  teamIds?: string[];
  /** 사진 (DEC-185): the whole list in order. Left out, the server keeps what it has. */
  photos?: NoticePhotoInput[];
};

export type NoticeWriteResult = { notice: OperatorNotice; notifiedCount: number };

/** `publish: true` creates and publishes in one request (the D3 three-tap path). */
export function createNotice(eventId: string, input: NoticeInput & { publish: boolean }): Promise<NoticeWriteResult> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/notices`, {
    method: "POST",
    body: {
      title: input.title,
      body: input.body,
      important: input.important,
      pinned: input.pinned,
      audience: audienceBody(input.audience, input.picks),
      publish: input.publish,
      ...(input.teamIds && input.teamIds.length > 0 ? { teamIds: input.teamIds } : {}),
      ...(input.photos && input.photos.length > 0 ? { photos: photosBody(input.photos) } : {}),
    },
  }).then(parseWriteResult);
}

export type NoticePatch = Partial<NoticeInput> & { expectedVersion: number; notify?: boolean };

/** Sends only the changed keys. `notify` matters only for a published notice whose content changes. */
export function patchNotice(eventId: string, noticeId: string, patch: NoticePatch): Promise<NoticeWriteResult> {
  const body: Record<string, unknown> = { expectedVersion: patch.expectedVersion };
  if (patch.title !== undefined) body.title = patch.title;
  if (patch.body !== undefined) body.body = patch.body;
  if (patch.important !== undefined) body.important = patch.important;
  if (patch.pinned !== undefined) body.pinned = patch.pinned;
  if (patch.audience !== undefined) body.audience = audienceBody(patch.audience, patch.picks ?? NO_PICKS);
  if (patch.teamIds !== undefined) body.teamIds = patch.teamIds;
  if (patch.photos !== undefined) body.photos = photosBody(patch.photos);
  if (patch.notify) body.notify = true;
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/notices/${noticeId}`, { method: "PATCH", body }).then(
    parseWriteResult,
  );
}

/** Only a DRAFT is deleted. */
export function deleteNotice(eventId: string, noticeId: string, expectedVersion: number): Promise<void> {
  return apiRequest<void>(`/api/v1/operator/events/${eventId}/notices/${noticeId}`, {
    method: "DELETE",
    query: { expectedVersion },
  });
}

export type NoticeCommand = "publish" | "archive" | "unarchive";
export type NoticeCommandResult = NoticeWriteResult & {
  result: "PUBLISHED" | "ALREADY_PUBLISHED" | "ARCHIVED" | "ALREADY_ARCHIVED" | "UNARCHIVED";
};

export function noticeCommand(
  eventId: string,
  noticeId: string,
  command: NoticeCommand,
  expectedVersion: number,
): Promise<NoticeCommandResult> {
  return apiRequest<unknown>(`/api/v1/operator/events/${eventId}/notices/${noticeId}/${command}`, {
    method: "POST",
    body: { expectedVersion },
  }).then((value) => {
    const base = parseWriteResult(value);
    const result = (value as Record<string, unknown>).result;
    if (
      result !== "PUBLISHED" &&
      result !== "ALREADY_PUBLISHED" &&
      result !== "ARCHIVED" &&
      result !== "ALREADY_ARCHIVED" &&
      result !== "UNARCHIVED"
    ) {
      throw unexpected();
    }
    return { ...base, result };
  });
}

/** The `409 CONFLICT` with `reason: PIN_LIMIT`: ids of the pinned published notices, newest first. */
export function pinLimitIds(error: unknown): string[] | null {
  if (!(error instanceof ApiError) || error.code !== "CONFLICT" || error.extensions.reason !== "PIN_LIMIT") return null;
  const ids = error.extensions.pinnedNoticeIds;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}

/** Who changed the notice first, from the `409 CONCURRENT_MODIFICATION` summary (no title or body). */
export function conflictEditor(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.code !== "CONCURRENT_MODIFICATION") return null;
  const notice = error.extensions.notice;
  if (!isRecord(notice)) return null;
  return typeof notice.updatedByDisplayName === "string" ? notice.updatedByDisplayName : null;
}

// ---------------------------------------------------------------------------------------------
// Participant (GET /api/v1/participant/notices…). No author name and no raw audience: only
// `leadersOnly`. Reading a detail does not mark it read; the screen calls markNoticeRead.

export type ParticipantNotice = {
  noticeId: string;
  title: string;
  bodyPreview: string;
  important: boolean;
  pinned: boolean;
  leadersOnly: boolean;
  publishedAt: string;
  editedAt: string | null;
  unread: boolean;
};

export type ParticipantNoticeDetail = ParticipantNotice & { body: string; photoIds: string[] };

export type ParticipantNoticePage = { items: ParticipantNotice[]; nextBefore: string | null };

export function listParticipantNotices(
  query: { before?: string; limit?: number } = {},
  signal?: AbortSignal,
): Promise<ParticipantNoticePage> {
  return apiRequest<unknown>("/api/v1/participant/notices", {
    query: { before: query.before, limit: query.limit },
    signal,
  }).then((value) => {
    if (!isRecord(value) || !Array.isArray(value.items)) throw unexpected();
    return {
      items: value.items.map(parseParticipantNotice),
      nextBefore: typeof value.nextBefore === "string" ? value.nextBefore : null,
    };
  });
}

export function getParticipantNotice(noticeId: string, signal?: AbortSignal): Promise<ParticipantNoticeDetail> {
  return apiRequest<unknown>(`/api/v1/participant/notices/${noticeId}`, { signal }).then((value) => {
    const item = parseParticipantNotice(value);
    const body = (value as Record<string, unknown>).body;
    if (typeof body !== "string") throw unexpected();
    return { ...item, body, photoIds: strings((value as Record<string, unknown>).photoIds) };
  });
}

/** Marks every notification that points at this notice as read. Returns the new unread count. */
export function markNoticeRead(noticeId: string): Promise<{ unreadCount: number }> {
  return apiRequest<unknown>("/api/v1/participant/notifications/read", {
    method: "POST",
    body: { target: { type: "NOTICE", id: noticeId } },
  }).then((value) => ({
    unreadCount: isRecord(value) && typeof value.unreadCount === "number" ? value.unreadCount : 0,
  }));
}

// ---------------------------------------------------------------------------------------------

function parseWriteResult(value: unknown): NoticeWriteResult {
  if (!isRecord(value)) throw unexpected();
  return {
    notice: parseOperatorNotice(value.notice),
    notifiedCount: typeof value.notifiedCount === "number" ? value.notifiedCount : 0,
  };
}

function parseOperatorNotice(value: unknown): OperatorNotice {
  if (
    !isRecord(value) ||
    typeof value.noticeId !== "string" ||
    typeof value.title !== "string" ||
    typeof value.body !== "string" ||
    typeof value.version !== "number" ||
    !isStatus(value.status)
  ) {
    throw unexpected();
  }
  return {
    noticeId: value.noticeId,
    title: value.title,
    body: value.body,
    important: value.important === true,
    pinned: value.pinned === true,
    audience: audienceOf(value.audience),
    picks: picksOf(value.audience),
    status: value.status,
    version: value.version,
    firstPublishedAt: text(value.firstPublishedAt),
    publishedAt: text(value.publishedAt),
    editedAt: text(value.editedAt),
    archivedAt: text(value.archivedAt),
    createdByDisplayName: text(value.createdByDisplayName),
    updatedByDisplayName: text(value.updatedByDisplayName),
    updatedAt: text(value.updatedAt),
    reads: readsOf(value.reads),
    teamIds: strings(value.teamIds),
    photoIds: strings(value.photoIds),
  };
}

function photosBody(photos: NoticePhotoInput[]): ({ photoId: string } | { mediaType: string; data: string })[] {
  return photos.map(({ photoId, data }) => (photoId ? { photoId } : { mediaType: "image/jpeg", data: data ?? "" }));
}

function readsOf(value: unknown): NoticeReads | null {
  if (!isRecord(value) || typeof value.read !== "number" || typeof value.total !== "number") return null;
  return { read: value.read, total: value.total };
}

function parseParticipantNotice(value: unknown): ParticipantNotice {
  if (
    !isRecord(value) ||
    typeof value.noticeId !== "string" ||
    typeof value.title !== "string" ||
    typeof value.publishedAt !== "string"
  ) {
    throw unexpected();
  }
  return {
    noticeId: value.noticeId,
    title: value.title,
    bodyPreview: typeof value.bodyPreview === "string" ? value.bodyPreview : "",
    important: value.important === true,
    pinned: value.pinned === true,
    leadersOnly: value.leadersOnly === true,
    publishedAt: value.publishedAt,
    editedAt: text(value.editedAt),
    unread: value.unread === true,
  };
}

export function audienceBody(audience: NoticeAudienceType, picks: NoticePicks = NO_PICKS): { type: string; ids?: string[] }[] {
  const kinds: NoticePickKind[] = ["GROUP", "RIDE", "ROOM"];
  return [
    ...noticeGroups(audience).map((type) => ({ type })),
    ...kinds.flatMap((type) => {
      const ids = picks.items.filter((one) => one.kind === type).map((one) => one.id);
      return ids.length > 0 ? [{ type, ids }] : [];
    }),
    ...(picks.unpaid ? [{ type: "UNPAID" }] : []),
  ];
}

function picksOf(value: unknown): NoticePicks {
  const entries = Array.isArray(value) ? value.filter(isRecord) : [];
  return {
    items: entries.flatMap((entry) => {
      const kind = entry.type;
      if (kind !== "GROUP" && kind !== "RIDE" && kind !== "ROOM") return [];
      return (Array.isArray(entry.targets) ? entry.targets : []).flatMap((one) =>
        // No name: the latest publication no longer has it, so nobody is in it.
        isRecord(one) && typeof one.id === "string" && typeof one.name === "string"
          ? [{ kind, id: one.id, name: pickName({ name: one.name, leg: one.leg }) } as NoticePick]
          : [],
      );
    }),
    unpaid: entries.some((entry) => entry.type === "UNPAID"),
  };
}

function audienceOf(value: unknown): NoticeAudienceType {
  const types = Array.isArray(value) ? value.map((entry) => (isRecord(entry) ? entry.type : undefined)) : [];
  const groups = types.filter((type): type is NoticeGroup => type === "ALL" || type === "LEADERS" || type === "STAFF");
  return audienceFromGroups(groups) ?? (types.length > 0 ? "PICKED" : "ALL");
}

function isStatus(value: unknown): value is NoticeStatus {
  return value === "DRAFT" || value === "PUBLISHED" || value === "ARCHIVED";
}

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function unexpected(): ApiError {
  return new ApiError({ status: 200, code: "UNEXPECTED" });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
