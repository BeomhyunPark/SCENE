import { apiRequest } from "./client";
import type { LifecycleStatus } from "./events";

/** One event on the app owner's overview (#1390) and how far it got. */
export type WatchEvent = {
  eventId: string;
  name: string;
  lifecycleStatus: LifecycleStatus;
  startDate: string | null;
  endDate: string | null;
  dates: string[] | null;
  formMade: boolean;
  formOpened: boolean;
  applied: boolean;
  /** Applications that stand; withdrawn ones are left out. */
  applications: number;
  schedulePublished: boolean;
};

export type WatchSpace = {
  spaceId: string;
  name: string;
  /** Masked by the server, like every person here (#1392). */
  ownerNames: string[];
  memberCount: number;
  lastActiveAt: string | null;
  /** This month's (Asia/Seoul) answered AI calls and about what they cost. */
  aiCalls: number;
  aiCostUsd: number;
  events: WatchEvent[];
};

/** Signed in and belongs to no organization yet. The name is masked. */
export type WatchNewcomer = { name: string; signedUpAt: string; lastActiveAt: string | null };

/** One place where the server failed in the last 7 days (#1392). */
export type WatchFailure = {
  errorId: string;
  spaceId: string | null;
  spaceName: string | null;
  eventName: string | null;
  method: string;
  route: string;
  error: string;
  place: string;
  times: number;
  lastAt: string;
};

export type WatchView = {
  spaces: WatchSpace[];
  newcomers: WatchNewcomer[];
  /** This month's AI by feature, most expensive first. */
  ai: { feature: string; calls: number; costUsd: number }[];
  /** Events a person turned each feature on for. A feature nobody chose is missing. */
  features: { feature: string; events: number }[];
  errors: WatchFailure[];
};

export type WatchStep = { at: string; kind: string; eventName: string | null; detail: string | null };

/** The key goes in a header, out of the access log. */
function watchRequest<T>(path: string, key: string, signal?: AbortSignal, body?: unknown): Promise<T> {
  return apiRequest<T>(path, {
    headers: { "X-Watch-Key": encodeURIComponent(key) },
    signal,
    ...(body === undefined ? {} : { method: "POST" as const, body }),
  });
}

/** The overview, for the one account the server is set to. Anyone else gets 404. */
export function getWatch(key: string, signal?: AbortSignal): Promise<WatchView> {
  return watchRequest("/api/v1/operator/watch", key, signal);
}

/** What one organization did, oldest first. */
export function getWatchActivity(key: string, spaceId: string, signal?: AbortSignal): Promise<WatchStep[]> {
  return watchRequest<{ steps: WatchStep[] }>(`/api/v1/operator/watch/spaces/${spaceId}/activity`, key, signal).then((view) => view.steps);
}

/** One sign-in or data view (#1396). `kind` is SIGN_IN, SIGN_IN_FAILED, SIGN_OUT or an audit action. */
export type WatchAccessRow = {
  at: string;
  kind: string;
  name: string | null;
  spaceName: string | null;
  eventName: string | null;
  reason: string | null;
  count: number | null;
  ip: string | null;
};

/** The last 35 days of 접속 기록, newest first. `more` when the server cut the list. */
export function getWatchAccess(key: string, signal?: AbortSignal): Promise<{ rows: WatchAccessRow[]; more: boolean }> {
  return watchRequest("/api/v1/operator/watch/access", key, signal);
}

/** Why an account cannot be deleted yet (#1394). SELF is the app owner's own account. */
export type DeletionBlock = { kind: "SPACE_OWNER" | "EVENT_OWNER" | "RECEIVING" | "RUNNING" | "SELF"; spaceName: string | null; eventName: string | null };

/** An organization the account is in; `deleted` when no one else is, so it goes with the account. */
export type DeletionSpace = { spaceId: string; name: string; role: string; deleted: boolean; events: number };

export type DeletionAccount = {
  userId: string;
  name: string;
  signedUpAt: string;
  lastActiveAt: string | null;
  spaces: DeletionSpace[];
  blocks: DeletionBlock[];
};

/** An email finds accounts. Sent in the body, out of the access log. */
export function findDeletion(key: string, query: string): Promise<{ accounts: DeletionAccount[] }> {
  return watchRequest("/api/v1/operator/watch/deletions/find", key, undefined, { query });
}

export function deleteWatchAccount(key: string, userId: string): Promise<{ deletedSpaces: number }> {
  return watchRequest(`/api/v1/operator/watch/accounts/${userId}/delete`, key, undefined, {});
}

/** The organization's name typed back. */
export function deleteWatchSpace(key: string, spaceId: string, name: string): Promise<{ deletedEvents: number }> {
  return watchRequest(`/api/v1/operator/watch/spaces/${spaceId}/delete`, key, undefined, { name });
}
