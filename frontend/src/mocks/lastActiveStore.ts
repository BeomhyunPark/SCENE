import { localUsers } from "./fixtures/seed";

/**
 * Mock `users.last_active_at` (#955). The server writes it on each authenticated operator request
 * (at most once a minute), so a list call marks the viewer as active now. The seed gives the other
 * local accounts a spread of values so 접속 중 / n분 전 / n시간 전 / 접속 기록 없음 all show.
 */
const lastActive = new Map<string, string>();

const MINUTE = 60_000;

function seed(): void {
  lastActive.clear();
  const now = Date.now();
  const [, manager, staff] = localUsers;
  lastActive.set(manager.userId, new Date(now - 12 * MINUTE).toISOString());
  lastActive.set(staff.userId, new Date(now - 3 * 60 * MINUTE).toISOString());
}
seed();

/** Records an authenticated operator request by this user now. */
export function touchLastActive(userId: string): void {
  lastActive.set(userId, new Date().toISOString());
}

export function lastActiveOf(userId: string): string | null {
  return lastActive.get(userId) ?? null;
}

/** Test hook: set or clear one account's last activity. */
export function setMockLastActive(userId: string, at: string | null): void {
  if (at === null) lastActive.delete(userId);
  else lastActive.set(userId, at);
}

export function resetLastActiveStore(): void {
  seed();
}
