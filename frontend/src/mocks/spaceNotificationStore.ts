import { roleIn, membersOf } from "./operatorStore";

/**
 * Organization notifications in the mock (#604), shaped like the server's `space_notifications`:
 * only the space's OWNERs receive them, not the person who acted, newest `seq` first, never merged.
 */
export type MockSpaceNotification = {
  notificationId: string;
  seq: number;
  spaceId: string;
  userId: string;
  kind: string;
  target: { type: string; id: string | null };
  title: string;
  body: string | null;
  createdAt: string;
  readAt: string | null;
};

let rows: MockSpaceNotification[] = [];
let seq = 0;

export function resetSpaceNotificationStore(): void {
  rows = [];
  seq = 0;
}

/** One row for each OWNER of the space except `exceptUserId`, like `SpaceNotifications#make`. */
export function notifyOwners(
  spaceId: string,
  exceptUserId: string,
  draft: { kind: string; target: { type: string; id: string | null }; title: string; body: string | null },
): void {
  const now = new Date().toISOString();
  for (const member of membersOf(spaceId)) {
    if (member.role !== "OWNER" || member.userId === exceptUserId) continue;
    seq += 1;
    rows.push({
      notificationId: crypto.randomUUID(),
      seq,
      spaceId,
      userId: member.userId,
      kind: draft.kind,
      target: draft.target,
      title: draft.title.slice(0, 80),
      body: draft.body ? draft.body.slice(0, 200) : null,
      createdAt: now,
      readAt: null,
    });
  }
}

export function isOwner(spaceId: string, userId: string): boolean {
  return roleIn(spaceId, userId) === "OWNER";
}

function own(spaceId: string, userId: string): MockSpaceNotification[] {
  return rows.filter((row) => row.spaceId === spaceId && row.userId === userId).sort((a, b) => b.seq - a.seq);
}

function unreadOf(spaceId: string, userId: string): number {
  return Math.min(own(spaceId, userId).filter((row) => row.readAt === null).length, 100);
}

export function pageOf(spaceId: string, userId: string, before: number | null, limit: number) {
  const all = own(spaceId, userId).filter((row) => before === null || row.seq < before);
  const items = all.slice(0, limit).map((row) => ({
    notificationId: row.notificationId,
    seq: row.seq,
    kind: row.kind,
    target: row.target,
    title: row.title,
    body: row.body,
    important: false,
    count: 1,
    createdAt: row.createdAt,
    readAt: row.readAt,
  }));
  return {
    items,
    unreadCount: unreadOf(spaceId, userId),
    nextBefore: all.length > limit ? items[items.length - 1].seq : null,
  };
}

/** Marks the user's own unread rows read; null when the body is not a valid read request. */
export function markRead(spaceId: string, userId: string, body: unknown): number | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  if (keys.length !== 1) return null;
  const now = new Date().toISOString();
  const record = body as Record<string, unknown>;
  const mine = own(spaceId, userId).filter((row) => row.readAt === null);
  if (keys[0] === "notificationIds") {
    const ids = record.notificationIds;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 50 || !ids.every((id) => typeof id === "string")) return null;
    for (const row of mine) if (ids.includes(row.notificationId)) row.readAt = now;
  } else if (keys[0] === "upToSeq") {
    const upTo = record.upToSeq;
    if (typeof upTo !== "number" || !Number.isInteger(upTo) || upTo < 1) return null;
    for (const row of mine) if (row.seq <= upTo) row.readAt = now;
  } else {
    return null;
  }
  return unreadOf(spaceId, userId);
}
