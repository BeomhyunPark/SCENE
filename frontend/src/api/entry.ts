import { apiRequest } from "./client";

/**
 * The event's one short participant address `/e/{code}` (#555). Operators share it; it opens the
 * apply form while applications are open and the participant sign-in otherwise.
 */
export function getEventEntry(eventId: string, signal?: AbortSignal): Promise<{ code: string }> {
  return apiRequest<{ code: string }>(`/api/v1/operator/events/${eventId}/entry`, { signal });
}

/** `formId` is the form taking applications, or null when applications are not open. */
export type PublicEntry = { eventId: string; formId: string | null };

export function resolveEntry(code: string, signal?: AbortSignal): Promise<PublicEntry> {
  return apiRequest<PublicEntry>(`/api/v1/public/entries/${encodeURIComponent(code)}`, { signal });
}

/** The address operators share, on this origin. */
export function entryAddress(code: string): string {
  return `${window.location.origin}/e/${code}`;
}
