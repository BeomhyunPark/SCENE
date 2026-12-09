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

/** Raises the mark and returns the one before this read, 0 when never opened (#859). */
export function markSeenRevision(eventId: string, userId: string, participantId: string, revision: number): number {
  const at = key(eventId, userId, participantId);
  const before = seen.get(at) ?? 0;
  seen.set(at, Math.max(before, revision));
  return before;
}

export function seenRevisionOf(eventId: string, userId: string, participantId: string): number {
  return seen.get(key(eventId, userId, participantId)) ?? 0;
}
