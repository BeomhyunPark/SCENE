import { localUsers } from "./fixtures/seed";
import { readParticipantGroup } from "./groupStore";
import { eventById } from "./operatorStore";
import { bumpFeed } from "./participantFeedStore";
import { checkInCandidates } from "./participantStore";
import { notifyOperators, operatorsWith } from "./notificationStore";
import { hasUnreadTarget, markTargetReadForAll, notifyParticipants, targetReads } from "./participantNotificationStore";
import { audienceOptions, knownPicks, pickEntries, pickedBy, readsFinance, type PickRow, type PickType } from "./noticeTargets";
import { permissionsFor, teamOfOperator } from "./taskStore";

/**
 * Shaped like NoticeController and ParticipantNoticeController (DEC-082, api.md "공지", D2 #434).
 * Participant notifications for notices go to `participantNotificationStore` (B5 #463), which the
 * list's `unread`, the inbox and `POST /participant/notifications/read` share. Titles and bodies are
 * never logged.
 */
/** EVERYONE is the stored `[ALL, STAFF]` pair (#1216). PICKED holds only `picks` (DEC-178). */
type Audience = "EVERYONE" | "ALL" | "LEADERS" | "STAFF" | "LEADERS_STAFF" | "PICKED";
type Status = "DRAFT" | "PUBLISHED" | "ARCHIVED";

type Row = {
  eventId: string;
  noticeId: string;
  title: string;
  body: string;
  important: boolean;
  pinned: boolean;
  audience: Audience;
  /** 조·차량·방·회비 미납자 (DEC-178), next to `audience`. */
  picks: PickRow[];
  status: Status;
  version: number;
  firstPublishedAt: string | null;
  publishedAt: string | null;
  editedAt: string | null;
  archivedAt: string | null;
  createdBy: string;
  updatedBy: string;
  updatedAt: string;
  /** Mock only: an increasing number so equal timestamps keep a stable order. */
  order: number;
  /** 팀 (#1273): the teams that read it. */
  teamIds?: string[];
  /** 사진 (DEC-185), in order; the bytes are in `photoBytes`. */
  photoIds?: string[];
};

const photoBytes = new Map<string, string>();

/** The kept ids and the new JPEGs as one ordered list of ids; null when the shape is wrong. */
function photoIdsOf(value: unknown, had: string[]): string[] | null {
  if (!Array.isArray(value) || value.length > 5) return null;
  const ids: string[] = [];
  for (const item of value as (Record<string, unknown> | null)[]) {
    if (typeof item?.photoId === "string" && had.includes(item.photoId)) ids.push(item.photoId);
    else if (item?.mediaType === "image/jpeg" && typeof item.data === "string" && item.data) {
      const id = crypto.randomUUID();
      photoBytes.set(id, item.data);
      ids.push(id);
    } else return null;
  }
  return ids;
}

function teamIdsOf(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.some((one) => typeof one !== "string")) return null;
  return [...new Set(value as string[])];
}

type NoticeKind = "NOTICE_PUBLISHED" | "NOTICE_UPDATED";

export type NoticeFailure = { status: number; code: string; [key: string]: unknown };

const PIN_LIMIT = 3;
let rows: Row[] = [];
let order = 0;
let clock = 0;
/** `notice_boards.version`: every real write of the event's notices, whatever the audience (operator `updates.notices`). */
const boards = new Map<string, number>();

export function noticeBoardVersion(eventId: string): number {
  return boards.get(eventId) ?? 0;
}

function bumpBoard(eventId: string): void {
  boards.set(eventId, noticeBoardVersion(eventId) + 1);
}

export function resetNoticeStore(): void {
  boards.clear();
  photoBytes.clear();
  rows = [];
  order = 0;
  clock = 0;
}

/** Strictly increasing ISO time, so two writes in one millisecond still sort. */
function now(): string {
  clock = Math.max(clock + 1, Date.now());
  return new Date(clock).toISOString();
}

function nameOf(userId: string): string | null {
  return localUsers.find((user) => user.userId === userId)?.displayName ?? null;
}

function toBody(row: Row, team: string | null = null, actorId: string | null = null) {
  return {
    photoIds: row.photoIds ?? [],
    teamIds: team === null ? (row.teamIds ?? []) : [],
    noticeId: row.noticeId,
    title: row.title,
    body: row.body,
    important: row.important,
    pinned: row.pinned,
    audience: [...groupsOf(row.audience).map((type) => ({ type })), ...pickEntries(row.eventId, row.picks)],
    status: row.status,
    version: row.version,
    firstPublishedAt: row.firstPublishedAt,
    publishedAt: row.publishedAt,
    editedAt: row.editedAt,
    archivedAt: row.archivedAt,
    createdByDisplayName: nameOf(row.createdBy),
    updatedByDisplayName: nameOf(row.updatedBy),
    updatedAt: row.updatedAt,
    reads: hidesReads(row, actorId) ? null : readsOf(row),
  };
}

/** D6: only a published notice participants see has a count (DEC-082 Follow-up 2026-12-03). */
function readsOf(row: Row): { read: number; total: number } | null {
  if (row.status !== "PUBLISHED" || !reachesParticipants(row)) return null;
  const people = checkInCandidates(row.eventId).map((person) => person.participantId);
  // A picked notice counts the people it is for now; the others keep DEC-082's rule.
  const active = new Set(row.picks.length > 0 ? people.filter((id) => participantSees(row, id)) : people);
  return targetReads("NOTICE", row.noticeId, active);
}

/** The count of a notice for 회비 미납자 is how many have not paid. */
function hidesReads(row: Row, actorId: string | null): boolean {
  return actorId !== null && row.picks.some((pick) => pick.type === "UNPAID") && !readsFinance(row.eventId, actorId);
}

function field(name: string): NoticeFailure {
  return { status: 400, code: "VALIDATION_FAILED", errors: [{ field: name }] };
}

function gate(eventId: string, actorId: string, write: boolean): NoticeFailure | null {
  if (!eventById(eventId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  const perms = permissionsFor(eventId, actorId, actorId);
  if ("status" in perms) return perms;
  if (write && !perms.effective.includes("NOTICE_WRITE")) return { status: 403, code: "FORBIDDEN" };
  return null;
}

function archivedEvent(eventId: string): NoticeFailure | null {
  const status = eventById(eventId)?.lifecycleStatus;
  return status === "ARCHIVED" ? { status: 409, code: "EVENT_ARCHIVED", eventStatus: status } : null;
}

function find(eventId: string, noticeId: string): Row | undefined {
  return rows.find((row) => row.eventId === eventId && row.noticeId === noticeId);
}

const PICK_TYPES: unknown[] = ["GROUP", "RIDE", "ROOM", "UNPAID"];

/** Splits the request's audience into the fixed groups and the picks (DEC-178). ALL drops the picks. */
function readAudience(value: unknown): { audience: Audience; picks: PickRow[] } | null {
  if (!Array.isArray(value) || value.length < 1) return null;
  const entries = value as (Record<string, unknown> | null)[];
  const picks: PickRow[] = [];
  const fixed: unknown[] = [];
  for (const item of entries) {
    if (!item || typeof item !== "object" || !PICK_TYPES.includes(item.type)) {
      fixed.push(item);
      continue;
    }
    const type = item.type as PickType;
    if (picks.some((pick) => pick.type === type)) return null;
    if (type === "UNPAID") {
      if ("ids" in item) return null;
      picks.push({ type, ids: [] });
      continue;
    }
    const ids = item.ids;
    if (!Array.isArray(ids) || ids.length === 0 || ids.some((id) => typeof id !== "string")) return null;
    picks.push({ type, ids: [...new Set(ids as string[])].sort() });
  }
  const audience = fixed.length === 0 ? "PICKED" : isAudience(fixed);
  if (!audience) return null;
  return { audience, picks: audience === "ALL" || audience === "EVERYONE" ? [] : picks };
}

function isAudience(value: unknown): Exclude<Audience, "PICKED"> | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 3) return null;
  const types: unknown[] = [];
  for (const item of value as (Record<string, unknown> | null)[]) {
    if (!item || typeof item !== "object" || Object.keys(item).some((key) => key !== "type")) return null;
    types.push(item.type);
  }
  if (new Set(types).size !== types.length || types.some((type) => type !== "ALL" && type !== "LEADERS" && type !== "STAFF")) return null;
  const all = types.includes("ALL");
  const staff = types.includes("STAFF");
  if (all) return staff ? "EVERYONE" : "ALL";
  if (types.includes("LEADERS")) return staff ? "LEADERS_STAFF" : "LEADERS";
  return "STAFF";
}

function groupsOf(audience: Audience): ("ALL" | "LEADERS" | "STAFF")[] {
  if (audience === "EVERYONE") return ["ALL", "STAFF"];
  if (audience === "LEADERS_STAFF") return ["LEADERS", "STAFF"];
  if (audience === "PICKED") return [];
  return [audience];
}

function cleanTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length >= 1 && [...trimmed].length <= 100 ? trimmed : null;
}

function cleanBody(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length >= 1 && [...trimmed].length <= 5000 ? trimmed : null;
}

function pinnedPublished(eventId: string, except?: string): Row[] {
  return rows
    .filter((row) => row.eventId === eventId && row.status === "PUBLISHED" && row.pinned && row.noticeId !== except)
    .sort(byPublishedDesc);
}

function pinLimit(eventId: string): NoticeFailure {
  return { status: 409, code: "CONFLICT", reason: "PIN_LIMIT", pinnedNoticeIds: pinnedPublished(eventId).map((row) => row.noticeId) };
}

function byPublishedDesc(a: Row, b: Row): number {
  return (b.publishedAt ?? b.updatedAt).localeCompare(a.publishedAt ?? a.updatedAt) || b.order - a.order;
}

function reachesParticipants(row: { audience: Audience; picks: PickRow[] }): boolean {
  return row.audience !== "STAFF" || row.picks.length > 0;
}

/** Who sees a notice among participants: active participants, for LEADERS the published leaders, and whoever is picked. */
function participantSees(row: Row, participantId: string): boolean {
  if (row.status !== "PUBLISHED" || !reachesParticipants(row)) return false;
  if (!checkInCandidates(row.eventId).some((person) => person.participantId === participantId)) return false;
  if (row.audience === "LEADERS" || row.audience === "LEADERS_STAFF") return readParticipantGroup(row.eventId, participantId).leader || pickedBy(row.eventId, row.picks, participantId);
  if (row.audience === "PICKED" || row.audience === "STAFF") return pickedBy(row.eventId, row.picks, participantId);
  return true;
}

/** Notifications for this notice; returns how many rows it made (participants + operators). */
function notify(row: Row, kind: NoticeKind, actorId: string): number {
  if (row.audience === "EVERYONE" || row.audience === "LEADERS_STAFF" || (row.audience === "STAFF" && row.picks.length > 0)) {
    const participants: Audience = row.audience === "EVERYONE" ? "ALL" : row.audience === "STAFF" ? "PICKED" : "LEADERS";
    return notify({ ...row, audience: "STAFF", picks: [] }, kind, actorId) + notify({ ...row, audience: participants }, kind, actorId);
  }
  if (row.audience === "STAFF") {
    const operators = operatorsWith(row.eventId, "EVENT_READ", actorId);
    const updated = kind === "NOTICE_UPDATED";
    notifyOperators(row.eventId, operators, {
      kind: updated ? "STAFF_NOTICE_UPDATED" : "STAFF_NOTICE_PUBLISHED",
      target: { type: "NOTICE", id: row.noticeId },
      title: updated ? (row.important ? "중요 공지 수정" : "공지 수정") : row.important ? "중요 운영진 공지" : "운영진 공지",
      body: row.title,
      important: row.important,
    });
    return operators.length;
  }
  // Same titles as NoticeService.draft: the body is the notice title.
  const title = kind === "NOTICE_UPDATED" ? (row.important ? "중요 공지 수정" : "공지 수정") : row.important ? "중요 공지" : "새 공지";
  const recipients = checkInCandidates(row.eventId)
    .map((person) => person.participantId)
    .filter((participantId) => participantSees(row, participantId));
  return notifyParticipants(row.eventId, recipients, {
    kind,
    target: { type: "NOTICE", id: row.noticeId },
    title,
    body: row.title,
    important: row.important,
  });
}

// ---------------------------------------------------------------------------------------------
// Operator

export function listOperatorNotices(eventId: string, actorId: string, search: URLSearchParams) {
  const denied = gate(eventId, actorId, false);
  if (denied) return denied;
  const statuses = (search.get("status") ?? "DRAFT,PUBLISHED").split(",");
  if (statuses.some((status) => !["DRAFT", "PUBLISHED", "ARCHIVED"].includes(status))) return field("status");
  const audiences = search.get("audience")?.split(",") ?? ["ALL", "LEADERS", "STAFF"];
  if (audiences.some((audience) => !["ALL", "LEADERS", "STAFF"].includes(audience))) return field("audience");
  const limit = Number(search.get("limit") ?? 30);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) return field("limit");
  const before = search.get("before");
  const start = before === null ? 0 : Number(before);
  if (!Number.isInteger(start) || start < 0) return field("before");
  const rank = (row: Row) => (row.status === "PUBLISHED" && row.pinned ? 0 : row.status === "DRAFT" ? 1 : 2);
  // 팀 (#1273): a team STAFF reads the published notices shared with their team only.
  const team = teamOfOperator(eventId, actorId);
  const sorted = rows
    .filter((row) => row.eventId === eventId && statuses.includes(row.status) && (row.picks.length > 0 || groupsOf(row.audience).some((group) => audiences.includes(group))))
    .filter((row) => team === null || (row.status === "PUBLISHED" && (row.teamIds ?? []).includes(team)))
    .sort((a, b) => {
      const byRank = rank(a) - rank(b);
      if (byRank !== 0) return byRank;
      if (rank(a) === 1) return b.updatedAt.localeCompare(a.updatedAt) || b.order - a.order;
      return byPublishedDesc(a, b);
    });
  const page = sorted.slice(start, start + limit);
  return {
    items: page.map((row) => toBody(row, team, actorId)),
    pinnedCount: pinnedPublished(eventId).length,
    nextBefore: start + limit < sorted.length ? String(start + limit) : null,
  };
}

export function readOperatorNotice(eventId: string, noticeId: string, actorId: string) {
  const denied = gate(eventId, actorId, false);
  if (denied) return denied;
  const row = find(eventId, noticeId);
  const team = teamOfOperator(eventId, actorId);
  if (row && team !== null && (row.status !== "PUBLISHED" || !(row.teamIds ?? []).includes(team))) {
    return { status: 404, code: "RESOURCE_NOT_FOUND" };
  }
  return row ? toBody(row, team, actorId) : { status: 404, code: "RESOURCE_NOT_FOUND" };
}

export function createOperatorNotice(eventId: string, actorId: string, input: unknown) {
  const denied = gate(eventId, actorId, true);
  if (denied) return denied;
  const body = input && typeof input === "object" ? (input as Record<string, unknown>) : null;
  if (!body) return field("body");
  const title = cleanTitle(body.title);
  if (title === null) return field("title");
  const text = cleanBody(body.body);
  if (text === null) return field("body");
  if (body.important !== undefined && typeof body.important !== "boolean") return field("important");
  if (body.pinned !== undefined && typeof body.pinned !== "boolean") return field("pinned");
  const chosen = readAudience(body.audience);
  if (!chosen || !knownPicks(eventId, chosen.picks)) return field("audience");
  const { audience, picks } = chosen;
  if (picks.some((pick) => pick.type === "UNPAID") && !readsFinance(eventId, actorId)) return { status: 403, code: "FORBIDDEN" };
  if (body.publish !== undefined && typeof body.publish !== "boolean") return field("publish");
  const teamIds = body.teamIds === undefined ? [] : teamIdsOf(body.teamIds);
  if (teamIds === null) return field("teamIds");
  const photoIds = body.photos === undefined ? [] : photoIdsOf(body.photos, []);
  if (photoIds === null) return field("photos");
  const archived = archivedEvent(eventId);
  if (archived) return archived;
  const publish = body.publish === true;
  const pinned = body.pinned === true;
  if (publish && pinned && pinnedPublished(eventId).length >= PIN_LIMIT) return pinLimit(eventId);
  const at = now();
  const row: Row = {
    eventId,
    noticeId: crypto.randomUUID(),
    title,
    body: text,
    important: body.important === true,
    pinned,
    audience,
    picks,
    status: publish ? "PUBLISHED" : "DRAFT",
    version: 1,
    firstPublishedAt: publish ? at : null,
    publishedAt: publish ? at : null,
    editedAt: null,
    archivedAt: null,
    createdBy: actorId,
    updatedBy: actorId,
    updatedAt: at,
    order: ++order,
    teamIds,
    photoIds,
  };
  rows.push(row);
  bumpBoard(eventId);
  let notifiedCount = 0;
  if (publish) {
    notifiedCount = notify(row, "NOTICE_PUBLISHED", actorId);
    if (reachesParticipants(row)) bumpFeed(eventId, "notices");
  }
  return { notice: toBody(row), notifiedCount };
}

export function patchOperatorNotice(eventId: string, noticeId: string, actorId: string, input: unknown) {
  const denied = gate(eventId, actorId, true);
  if (denied) return denied;
  const body = input && typeof input === "object" ? (input as Record<string, unknown>) : null;
  if (!body) return field("body");
  const next: Partial<Pick<Row, "title" | "body" | "important" | "pinned" | "audience" | "picks">> = {};
  if ("title" in body) {
    const title = cleanTitle(body.title);
    if (title === null) return field("title");
    next.title = title;
  }
  if ("body" in body) {
    const text = cleanBody(body.body);
    if (text === null) return field("body");
    next.body = text;
  }
  if ("important" in body) {
    if (typeof body.important !== "boolean") return field("important");
    next.important = body.important;
  }
  if ("pinned" in body) {
    if (typeof body.pinned !== "boolean") return field("pinned");
    next.pinned = body.pinned;
  }
  if ("audience" in body) {
    const chosen = readAudience(body.audience);
    if (!chosen) return field("audience");
    Object.assign(next, chosen);
  }
  if ("notify" in body && typeof body.notify !== "boolean") return field("notify");
  const teamIds = "teamIds" in body ? teamIdsOf(body.teamIds) : undefined;
  if (teamIds === null) return field("teamIds");
  const expected = body.expectedVersion;
  if (typeof expected !== "number" || !Number.isInteger(expected)) return field("expectedVersion");
  const archived = archivedEvent(eventId);
  if (archived) return archived;
  const row = find(eventId, noticeId);
  if (!row) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  if (row.version !== expected) return conflict(row);
  if (row.status === "ARCHIVED") return { status: 409, code: "INVALID_STATE_TRANSITION", noticeStatus: row.status };
  const photoIds = "photos" in body ? photoIdsOf(body.photos, row.photoIds ?? []) : (row.photoIds ?? []);
  if (photoIds === null) return field("photos");
  const photosChanged = photoIds.join() !== (row.photoIds ?? []).join();
  const contentKeys = ["title", "body", "important", "audience"] as const;
  const contentChanged =
    photosChanged ||
    contentKeys.some((key) => next[key] !== undefined && next[key] !== row[key]) ||
    (next.picks !== undefined && JSON.stringify(next.picks) !== JSON.stringify(row.picks));
  const pinChanged = next.pinned !== undefined && next.pinned !== row.pinned;
  // 보이는 팀 is no content: no new version.
  if (teamIds !== undefined) row.teamIds = teamIds;
  if (!contentChanged && !pinChanged) return { notice: toBody(row), notifiedCount: 0 };
  if (row.status === "PUBLISHED" && next.pinned === true && !row.pinned && pinnedPublished(eventId).length >= PIN_LIMIT) {
    return pinLimit(eventId);
  }
  const reachedBefore = reachesParticipants(row);
  Object.assign(row, next, { photoIds });
  const at = now();
  row.version += 1;
  row.updatedBy = actorId;
  row.updatedAt = at;
  bumpBoard(eventId);
  let notifiedCount = 0;
  if (row.status === "PUBLISHED") {
    if (contentChanged) row.editedAt = at;
    if (contentChanged && body.notify === true) notifiedCount = notify(row, "NOTICE_UPDATED", actorId);
    if (reachedBefore || reachesParticipants(row)) bumpFeed(eventId, "notices");
  }
  return { notice: toBody(row), notifiedCount };
}

export function deleteOperatorNotice(eventId: string, noticeId: string, actorId: string, search: URLSearchParams) {
  const denied = gate(eventId, actorId, true);
  if (denied) return denied;
  const expected = Number(search.get("expectedVersion"));
  if (!Number.isInteger(expected) || search.get("expectedVersion") === null) return field("expectedVersion");
  const archived = archivedEvent(eventId);
  if (archived) return archived;
  const row = find(eventId, noticeId);
  if (!row) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  if (row.version !== expected) return conflict(row);
  if (row.status !== "DRAFT") return { status: 409, code: "INVALID_STATE_TRANSITION", noticeStatus: row.status };
  rows = rows.filter((item) => item !== row);
  bumpBoard(eventId);
  return null;
}

export function commandOperatorNotice(
  eventId: string,
  noticeId: string,
  actorId: string,
  command: string,
  input: unknown,
) {
  const denied = gate(eventId, actorId, true);
  if (denied) return denied;
  const body = input && typeof input === "object" ? (input as Record<string, unknown>) : null;
  const expected = body?.expectedVersion;
  if (typeof expected !== "number" || !Number.isInteger(expected)) return field("expectedVersion");
  const archived = archivedEvent(eventId);
  if (archived) return archived;
  const row = find(eventId, noticeId);
  if (!row) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  if (command === "publish" && row.status === "PUBLISHED") return { result: "ALREADY_PUBLISHED", notice: toBody(row), notifiedCount: 0 };
  if (command === "archive" && row.status === "ARCHIVED") return { result: "ALREADY_ARCHIVED", notice: toBody(row), notifiedCount: 0 };
  if (row.version !== expected) return conflict(row);
  const at = now();
  if (command === "publish") {
    if (row.status !== "DRAFT") return { status: 409, code: "INVALID_STATE_TRANSITION", noticeStatus: row.status };
    if (row.pinned && pinnedPublished(eventId).length >= PIN_LIMIT) return pinLimit(eventId);
    Object.assign(row, { status: "PUBLISHED", firstPublishedAt: at, publishedAt: at });
    touch(row, actorId, at);
    const notifiedCount = notify(row, "NOTICE_PUBLISHED", actorId);
    if (reachesParticipants(row)) bumpFeed(eventId, "notices");
    return { result: "PUBLISHED", notice: toBody(row), notifiedCount };
  }
  if (command === "archive") {
    const wasPublished = row.status === "PUBLISHED";
    Object.assign(row, { status: "ARCHIVED", pinned: false, archivedAt: at });
    touch(row, actorId, at);
    markTargetReadForAll("NOTICE", row.noticeId);
    if (wasPublished && reachesParticipants(row)) bumpFeed(eventId, "notices");
    return { result: "ARCHIVED", notice: toBody(row), notifiedCount: 0 };
  }
  if (command === "unarchive") {
    if (row.status !== "ARCHIVED") return { status: 409, code: "INVALID_STATE_TRANSITION", noticeStatus: row.status };
    const restored: Status = row.firstPublishedAt ? "PUBLISHED" : "DRAFT";
    Object.assign(row, { status: restored, archivedAt: null });
    touch(row, actorId, at);
    if (restored === "PUBLISHED" && reachesParticipants(row)) bumpFeed(eventId, "notices");
    return { result: "UNARCHIVED", notice: toBody(row), notifiedCount: 0 };
  }
  return { status: 404, code: "RESOURCE_NOT_FOUND" };
}

/** POST …/{noticeId}/remind (DEC-178): the notification again, to the people who have not read it. */
export function remindOperatorNotice(eventId: string, noticeId: string, actorId: string) {
  const denied = gate(eventId, actorId, true) ?? archivedEvent(eventId);
  if (denied) return denied;
  const row = find(eventId, noticeId);
  if (!row) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  if (row.status !== "PUBLISHED") return { status: 409, code: "INVALID_STATE_TRANSITION", noticeStatus: row.status };
  const unread = checkInCandidates(eventId)
    .map((person) => person.participantId)
    .filter((id) => participantSees(row, id) && hasUnreadTarget(id, "NOTICE", noticeId));
  const notifiedCount = notifyParticipants(eventId, unread, {
    kind: "NOTICE_PUBLISHED",
    target: { type: "NOTICE", id: noticeId },
    title: row.important ? "중요 공지" : "새 공지",
    body: row.title,
    important: row.important,
  });
  return { notice: toBody(row, null, actorId), notifiedCount };
}

/** GET …/notices/audience-options. */
export function readAudienceOptions(eventId: string, actorId: string) {
  return gate(eventId, actorId, true) ?? audienceOptions(eventId, actorId);
}

function touch(row: Row, actorId: string, at: string): void {
  bumpBoard(row.eventId);
  row.version += 1;
  row.updatedBy = actorId;
  row.updatedAt = at;
}

function conflict(row: Row): NoticeFailure {
  return {
    status: 409,
    code: "CONCURRENT_MODIFICATION",
    notice: {
      noticeId: row.noticeId,
      status: row.status,
      version: row.version,
      updatedAt: row.updatedAt,
      updatedByDisplayName: nameOf(row.updatedBy),
    },
  };
}

/** Test seam: another operator edits the notice without this screen knowing. */
export function editAsOtherOperator(eventId: string, noticeId: string, changes: { title?: string; body?: string }): void {
  const row = find(eventId, noticeId);
  if (!row) return;
  Object.assign(row, changes);
  touch(row, localUsers[1].userId, now());
  if (row.status === "PUBLISHED") row.editedAt = row.updatedAt;
}

// ---------------------------------------------------------------------------------------------
// Participant

function participantItem(row: Row, participantId: string) {
  const flat = row.body.replace(/\s*\n\s*/g, " ");
  return {
    noticeId: row.noticeId,
    title: row.title,
    bodyPreview: [...flat].length > 80 ? `${[...flat].slice(0, 80).join("")}…` : flat,
    important: row.important,
    pinned: row.pinned,
    leadersOnly: row.audience === "LEADERS" || row.audience === "LEADERS_STAFF",
    publishedAt: row.publishedAt,
    editedAt: row.editedAt,
    unread: hasUnreadTarget(participantId, "NOTICE", row.noticeId),
  };
}

export function listParticipantNotices(eventId: string, participantId: string, search: URLSearchParams) {
  const limit = Number(search.get("limit") ?? 20);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) return field("limit");
  const before = search.get("before");
  const start = before === null ? 0 : Number(before);
  if (!Number.isInteger(start) || start < 0) return field("before");
  const visible = rows
    .filter((row) => row.eventId === eventId && participantSees(row, participantId))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || byPublishedDesc(a, b));
  return {
    items: visible.slice(start, start + limit).map((row) => participantItem(row, participantId)),
    nextBefore: start + limit < visible.length ? String(start + limit) : null,
  };
}

export function readParticipantNotice(eventId: string, participantId: string, noticeId: string) {
  const row = find(eventId, noticeId);
  if (!row || !participantSees(row, participantId)) return { status: 404, code: "RESOURCE_NOT_FOUND" };
  return { ...participantItem(row, participantId), body: row.body, photoIds: row.photoIds ?? [] };
}

/** base64 of a photo the reader may see, or null. `participantId` null is an operator who can read the notice. */
export function noticePhotoOf(eventId: string, noticeId: string, photoId: string, participantId: string | null): string | null {
  const row = find(eventId, noticeId);
  if (!row || !(row.photoIds ?? []).includes(photoId)) return null;
  if (participantId !== null && !participantSees(row, participantId)) return null;
  return photoBytes.get(photoId) ?? null;
}

