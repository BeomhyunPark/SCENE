/**
 * Mirror of `application_seen_revisions` (#844): the highest revision each operator opened on the
 * detail, per participant. The table's `seenRevision` reads it; only ever goes up.
 */
let seen = new Map<string, number>();

function key(eventId: string, userId: string, participantId: string): string {
  return `${eventId}:${userId}:${participantId}`;
}

export function resetSeenRevisionStore(): void {
  seen = new Map();
}

export function markSeenRevision(eventId: string, userId: string, participantId: string, revision: number): void {
  const at = key(eventId, userId, participantId);
  seen.set(at, Math.max(seen.get(at) ?? 0, revision));
}

export function seenRevisionOf(eventId: string, userId: string, participantId: string): number {
  return seen.get(key(eventId, userId, participantId)) ?? 0;
}
