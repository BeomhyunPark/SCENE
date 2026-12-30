import { apiRequest } from "./client";
import { ApiError } from "./errors";

/**
 * 행사 디자인 저장 (DEC-186, backend/docs/api.md "행사 디자인 저장"): one document per event and kind, saved with an
 * optimistic version. `expectedVersion` 0 is the first save; a stale one is `409 CONCURRENT_MODIFICATION`. What the
 * document holds is the kind's own business: `read` turns it into that, null for none or one it cannot read.
 */
export type StoredDesign<T> = { document: T | null; version: number };

const path = (eventId: string, kind: string) => `/api/v1/operator/events/${eventId}/designs/${kind}`;

export function getEventDesign<T>(eventId: string, kind: string, read: (value: unknown) => T | null, signal?: AbortSignal): Promise<StoredDesign<T>> {
  return apiRequest<unknown>(path(eventId, kind), { signal }).then((value) => parse(value, read));
}

export function saveEventDesign<T>(eventId: string, kind: string, document: T, expectedVersion: number, read: (value: unknown) => T | null): Promise<StoredDesign<T>> {
  return apiRequest<unknown>(path(eventId, kind), { method: "PUT", body: { document, expectedVersion } }).then((value) => parse(value, read));
}

function parse<T>(value: unknown, read: (value: unknown) => T | null): StoredDesign<T> {
  const stored = (typeof value === "object" && value !== null ? value : {}) as { document?: unknown; version?: unknown };
  if (typeof stored.version !== "number") throw new ApiError({ status: 200, code: "UNEXPECTED" });
  return { document: stored.document === null || stored.document === undefined ? null : read(stored.document), version: stored.version };
}
