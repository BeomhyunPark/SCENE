/**
 * When the operator last used the screen (#1406). The server locks after an hour without use; the
 * screen keeps its own clock so it covers itself at the same time, and hears the server's
 * OPERATOR_LOCKED through {@link announceLocked}.
 */
export const IDLE_MS = 60 * 60_000;

const LOCKED_EVENT = "scene:operator-locked";

let lastActive = Date.now();

export function noteActivity(at = Date.now()): void {
  lastActive = at;
}

export function lastActivity(): number {
  return lastActive;
}

export function announceLocked(): void {
  window.dispatchEvent(new Event(LOCKED_EVENT));
}

export function onLocked(listener: () => void): () => void {
  window.addEventListener(LOCKED_EVENT, listener);
  return () => window.removeEventListener(LOCKED_EVENT, listener);
}

/** A change the server counts as use: an operator write other than this device's push subscription. */
export function countsAsUse(method: string, path: string): boolean {
  return method !== "GET" && path.startsWith("/api/v1/operator/") && !path.startsWith("/api/v1/operator/push");
}
